/**
 * Flights. A flight is scheduled, then completed or cancelled. Completing it
 * deducts its flight time from the share's hours in the same transaction;
 * cancelling a completed flight gives those hours back with a reversing
 * entry, so the hour ledger stays append-only.
 */
import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import type { Db, Tx } from "@/lib/db";
import { aircraft, flights, hourLedger, owners, shares } from "@/lib/db/schema";
import { authorize, type Actor } from "@/lib/auth/policy";
import {
  completeFlightInput,
  flightInput,
  type CompleteFlightInput,
  type FlightInput,
} from "@/lib/validation/operations";
import { recordAudit } from "./audit";
import { emit } from "./outbox";
import { alertIfHoursLow } from "./hour-alerts";
import { notifyOwnerMembers, sendPendingEmails, type PendingEmail } from "./owner-notifications";
import { markFlightRequestScheduled, type RequestLeg } from "./flight-requests";
import { localeTag } from "@/lib/locale";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { ConflictError, NotFoundError } from "./errors";

type Flight = typeof flights.$inferSelect;

const columns = {
  id: flights.id,
  aircraftId: flights.aircraftId,
  registration: aircraft.registration,
  shareId: flights.shareId,
  ownerName: owners.legalName,
  fromAirport: flights.fromAirport,
  toAirport: flights.toAirport,
  departsAt: flights.departsAt,
  arrivesAt: flights.arrivesAt,
  flightMinutes: flights.flightMinutes,
  status: flights.status,
  source: flights.source,
};

const base = (db: Db) =>
  db
    .select(columns)
    .from(flights)
    .innerJoin(aircraft, eq(aircraft.id, flights.aircraftId))
    .leftJoin(shares, eq(shares.id, flights.shareId))
    .leftJoin(owners, eq(owners.id, shares.ownerId));

/** Flights in a time window for the back office, earliest first. */
export async function listFlights(
  db: Db,
  actor: Actor,
  opts: {
    from?: Date;
    to: Date;
    aircraftId?: string;
    status?: string;
    /** Newest first (the "Passés" list, a page at a time). */
    latestFirst?: boolean;
    limit?: number;
  },
) {
  authorize(actor, "fleet:read");
  const filters: SQL[] = [lt(flights.departsAt, opts.to)];
  if (opts.from) filters.push(gte(flights.departsAt, opts.from));
  if (opts.aircraftId) filters.push(eq(flights.aircraftId, opts.aircraftId));
  if (opts.status === "scheduled" || opts.status === "completed" || opts.status === "cancelled")
    filters.push(eq(flights.status, opts.status));
  return base(db)
    .where(and(...filters))
    .orderBy(opts.latestFirst ? desc(flights.departsAt) : asc(flights.departsAt))
    .limit(Math.min(opts.limit ?? 1000, 1000));
}

export async function getFlight(db: Db, actor: Actor, id: string) {
  authorize(actor, "fleet:read");
  return getFlightUnchecked(db, id);
}

/** For services that already checked the actor may see this flight (an owner's own). */
export async function getFlightUnchecked(db: Db, id: string) {
  const [row] = await base(db).where(eq(flights.id, id));
  if (!row) throw new NotFoundError("flight");
  return row;
}

/** The signed-in owner's own flights (on their shares): upcoming soonest first, past latest first. */
export async function listOwnerFlights(db: Db, actor: Actor) {
  if (actor.ownerIds.length === 0) return { upcoming: [], past: [] };
  authorize(actor, "fleet:read", { ownerIds: actor.ownerIds });
  const mine = and(inArray(shares.ownerId, [...actor.ownerIds]), isNull(aircraft.deletedAt));
  const now = new Date();
  // A flight in the air is still "upcoming" for its owner until it lands.
  const inProgress = sql`${flights.status} = 'scheduled' and ${flights.departsAt} < ${now}
    and coalesce(${flights.arrivesAt}, ${flights.departsAt} + interval '2 hours') > ${now}`;
  const [upcoming, past] = await Promise.all([
    base(db)
      .where(and(mine, or(gte(flights.departsAt, now), inProgress)))
      .orderBy(asc(flights.departsAt)),
    base(db)
      .where(and(mine, lt(flights.departsAt, now), sql`not (${inProgress})`))
      .orderBy(desc(flights.departsAt))
      .limit(200),
  ]);
  return { upcoming, past };
}

/** Checks the aircraft exists and, if given, that the share is an active share in it. */
async function assertAircraftAndShare(tx: Tx, aircraftId: string, shareId: string | null, at: Date) {
  const [plane] = await tx
    .select({ id: aircraft.id })
    .from(aircraft)
    .where(and(eq(aircraft.id, aircraftId), isNull(aircraft.deletedAt)));
  if (!plane) throw new NotFoundError("aircraft");
  if (!shareId) return;
  const [share] = await tx
    .select({ aircraftId: shares.aircraftId, endsOn: shares.endsOn })
    .from(shares)
    .where(eq(shares.id, shareId));
  if (!share) throw new NotFoundError("share");
  if (share.aircraftId !== aircraftId) throw new ConflictError("share_not_on_aircraft");
  if (share.endsOn && share.endsOn <= at.toISOString().slice(0, 10)) throw new ConflictError("share_ended");
}

/**
 * Puts a flight on the schedule. Planned from an owner's request, it plans
 * one leg of that request (closing it once every leg is planned) and tells
 * the owner's logins this flight is confirmed.
 */
export async function scheduleFlight(
  db: Db,
  actor: Actor,
  raw: FlightInput,
  opts: { requestId?: string; leg?: RequestLeg } = {},
) {
  authorize(actor, "operations:write");
  const input = flightInput.parse(raw);
  const { row, emails } = await db.transaction(async (tx) => {
    await assertAircraftAndShare(tx, input.aircraftId, input.shareId, input.departsAt);
    const [row] = await tx.insert(flights).values(input).returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.schedule",
      entityType: "flight",
      entityId: row.id,
      after: { ...input, requestId: opts.requestId, leg: opts.requestId ? (opts.leg ?? "outbound") : undefined },
    });
    await emit(tx, "flight.scheduled", flightPayload(row));
    const emails: PendingEmail[] = [];
    if (opts.requestId) {
      await markFlightRequestScheduled(tx, opts.requestId, row, opts.leg);
      const [share] = input.shareId
        ? await tx.select({ ownerId: shares.ownerId }).from(shares).where(eq(shares.id, input.shareId))
        : [];
      const [plane] = await tx
        .select({ registration: aircraft.registration })
        .from(aircraft)
        .where(eq(aircraft.id, input.aircraftId));
      if (share)
        emails.push(
          ...(await notifyOwnerMembers(
            tx,
            share.ownerId,
            "flight.confirmed",
            (locale) => ({
              aircraft: plane?.registration ?? "",
              route: `${row.fromAirport} → ${row.toAirport}`,
              when: new Intl.DateTimeFormat(localeTag(locale), {
                timeZone: OPERATOR_TIME_ZONE,
                day: "numeric",
                month: "long",
                hour: "numeric",
                minute: "2-digit",
              }).format(row.departsAt),
            }),
            { template: "flightConfirmed", path: "/flights" },
          )),
        );
    }
    return { row, emails };
  });
  await sendPendingEmails(db, emails);
  return row;
}

/** Changes a scheduled flight. Completed and cancelled flights are history and can't be edited. */
export async function updateFlight(db: Db, actor: Actor, id: string, raw: FlightInput) {
  authorize(actor, "operations:write");
  const input = flightInput.parse(raw);
  return db.transaction(async (tx) => {
    const before = await lockFlight(tx, id);
    if (before.status !== "scheduled") throw new ConflictError("flight_not_scheduled");
    await assertAircraftAndShare(tx, input.aircraftId, input.shareId, input.departsAt);
    const [row] = await tx.update(flights).set(input).where(eq(flights.id, id)).returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.update",
      entityType: "flight",
      entityId: id,
      before,
      after: input,
    });
    return row;
  });
}

export async function completeFlight(db: Db, actor: Actor, id: string, raw: CompleteFlightInput) {
  authorize(actor, "operations:write");
  const input = completeFlightInput.parse(raw);
  const { row, emails } = await db.transaction(async (tx) => {
    const flight = await lockFlight(tx, id);
    // Guards against completing the wrong row; the scheduling sync trusts the vendor instead.
    if (flight.status === "scheduled" && flight.departsAt > new Date()) throw new ConflictError("flight_not_departed");
    const row = await applyCompletion(tx, flight, input.flightTime, input.arrivesAt, actor.id);
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.complete",
      entityType: "flight",
      entityId: id,
      after: { flightMinutes: input.flightTime },
    });
    const emails = flight.shareId ? await alertIfHoursLow(tx, flight.shareId, input.flightTime) : [];
    return { row, emails };
  });
  await sendPendingEmails(db, emails);
  return row;
}

export async function cancelFlight(db: Db, actor: Actor, id: string, reason: string) {
  authorize(actor, "operations:write");
  return db.transaction(async (tx) => {
    const flight = await lockFlight(tx, id);
    const row = await applyCancellation(tx, flight, reason, actor.id);
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.cancel",
      entityType: "flight",
      entityId: id,
      before: { status: flight.status, flightMinutes: flight.flightMinutes },
      after: { reason: reason.trim() || null },
    });
    return row;
  });
}

const flightPayload = (f: Flight) => ({
  flightId: f.id,
  aircraftId: f.aircraftId,
  shareId: f.shareId,
  fromAirport: f.fromAirport,
  toAirport: f.toAirport,
  departsAt: f.departsAt.toISOString(),
  arrivesAt: f.arrivesAt?.toISOString() ?? null,
  flightMinutes: f.flightMinutes,
  status: f.status,
});

export async function lockFlight(tx: Tx, id: string): Promise<Flight> {
  const [flight] = await tx.select().from(flights).where(eq(flights.id, id)).for("update");
  if (!flight) throw new NotFoundError("flight");
  return flight;
}

/**
 * Marks a locked, scheduled flight completed and deducts its flight time from
 * the share's hours. Shared by the dispatcher's form and the scheduling sync.
 */
export async function applyCompletion(
  tx: Tx,
  flight: Flight,
  flightMinutes: number,
  arrivesAt: Date | null,
  actorUserId: string | null,
): Promise<Flight> {
  if (flight.status !== "scheduled") throw new ConflictError("flight_not_scheduled");
  const arrival = arrivesAt ?? flight.arrivesAt ?? new Date(flight.departsAt.getTime() + flightMinutes * 60_000);
  if (arrival <= flight.departsAt) throw new ConflictError("arrival_before_departure");
  const [row] = await tx
    .update(flights)
    .set({ status: "completed", flightMinutes, arrivesAt: arrival })
    .where(eq(flights.id, flight.id))
    .returning();
  await emit(tx, "flight.completed", flightPayload(row!));
  if (flight.shareId)
    await tx.insert(hourLedger).values({
      shareId: flight.shareId,
      kind: "flight",
      minutes: -flightMinutes,
      flightId: flight.id,
      createdByUserId: actorUserId,
    });
  return row!;
}

/** Cancels a locked flight. If it was completed, its hours go back to the share as an adjustment. */
export async function applyCancellation(
  tx: Tx,
  flight: Flight,
  reason: string,
  actorUserId: string | null,
): Promise<Flight> {
  if (flight.status === "cancelled") throw new ConflictError("flight_already_cancelled");
  if (flight.status === "completed" && flight.shareId) {
    const used = await tx
      .select({ minutes: hourLedger.minutes })
      .from(hourLedger)
      .where(eq(hourLedger.flightId, flight.id));
    const net = used.reduce((n, e) => n + e.minutes, 0);
    if (net !== 0)
      await tx.insert(hourLedger).values({
        shareId: flight.shareId,
        kind: "adjustment",
        minutes: -net,
        flightId: flight.id,
        note: reason.trim() || null,
        createdByUserId: actorUserId,
      });
  }
  const [row] = await tx.update(flights).set({ status: "cancelled" }).where(eq(flights.id, flight.id)).returning();
  await emit(tx, "flight.cancelled", { ...flightPayload(row!), wasCompleted: flight.status === "completed" });
  return row!;
}

/** Active shares, for the "whose hours" picker. Dispatchers need it without finance access. */
export async function listFlightShareOptions(db: Db, actor: Actor) {
  authorize(actor, "fleet:read");
  const today = new Date().toISOString().slice(0, 10);
  return db
    .select({
      id: shares.id,
      aircraftId: shares.aircraftId,
      ownerName: owners.legalName,
      percentageBp: shares.percentageBp,
    })
    .from(shares)
    .innerJoin(owners, eq(owners.id, shares.ownerId))
    .where(and(isNull(owners.deletedAt), or(isNull(shares.endsOn), gt(shares.endsOn, today))))
    .orderBy(asc(owners.legalName));
}
