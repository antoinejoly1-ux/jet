/**
 * Flights. A flight is scheduled, then completed or cancelled. Completing it
 * deducts its flight time from the share's hours in the same transaction;
 * cancelling a completed flight gives those hours back with a reversing
 * entry, so the hour ledger stays append-only.
 */
import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db, DbOrTx, Tx } from "@/lib/db";
import {
  aircraft,
  availabilityBlocks,
  flights,
  hourLedger,
  maintenanceEvents,
  owners,
  shares,
  user,
} from "@/lib/db/schema";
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
import { airportTimeZone } from "@/lib/airports";
import { formatNotificationTime } from "@/lib/notification-types";
import { ConflictError, NotFoundError } from "./errors";

type Flight = typeof flights.$inferSelect;

const pilot = alias(user, "pilot");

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
  pilotUserId: flights.pilotUserId,
  pilotName: pilot.name,
  pilotImage: pilot.image,
  passengers: flights.passengers,
  fboName: flights.fboName,
  fboAddress: flights.fboAddress,
  cancelReason: flights.cancelReason,
};

const base = (db: Db) =>
  db
    .select(columns)
    .from(flights)
    .innerJoin(aircraft, eq(aircraft.id, flights.aircraftId))
    .leftJoin(shares, eq(shares.id, flights.shareId))
    .leftJoin(owners, eq(owners.id, shares.ownerId))
    .leftJoin(pilot, eq(pilot.id, flights.pilotUserId));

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

/** The pilot must be a team login with the pilot role. */
async function assertPilot(tx: Tx, pilotUserId: string | null) {
  if (!pilotUserId) return;
  const [p] = await tx.select({ role: user.staffRole }).from(user).where(eq(user.id, pilotUserId));
  if (p?.role !== "pilot") throw new ConflictError("not_a_pilot");
}

/** The team's pilots, for the flight form's « Pilote » picker. */
export async function listPilotOptions(db: Db, actor: Actor) {
  authorize(actor, "fleet:read");
  return db
    .select({ id: user.id, name: user.name, image: user.image })
    .from(user)
    .where(eq(user.staffRole, "pilot"))
    .orderBy(asc(user.name));
}

/* ---------- Conflicts ---------- */

const HOUR_MS = 3_600_000;
/** Time an aircraft (and its pilot) needs on the ground between two flights. */
export const TURNAROUND_MS = 30 * 60_000;
/** Maintenance starting this soon after a flight lands still clashes: the aircraft must be back in the hangar. */
export const MAINTENANCE_LEAD_MS = 12 * HOUR_MS;
/** A flight with no arrival time is taken to last this long. */
const DEFAULT_FLIGHT_MS = 2 * HOUR_MS;

/** Where a flight ends: its arrival, else its flight time or two hours after departure. */
const flightEnd = sql`coalesce(${flights.arrivesAt}, ${flights.departsAt} + coalesce(${flights.flightMinutes}, 120) * interval '1 minute')`;

export type ScheduleConflict = {
  kind: "flight" | "maintenance" | "block" | "pilot";
  id: string;
  startsAt: Date;
  endsAt: Date | null;
  /** The route of a flight, or a maintenance job's title. */
  label: string | null;
  registration: string | null;
  pilotName: string | null;
};

/**
 * Everything that clashes with a flight being planned or moved: another flight
 * of the same aircraft (with a turnaround either side), maintenance under way
 * or starting within 12 hours of landing, a blocked period, and the pilot's
 * other flights. The dispatcher sees them and decides; nothing is refused.
 */
export async function findScheduleConflicts(
  db: DbOrTx,
  actor: Actor,
  q: {
    aircraftId: string;
    departsAt: Date;
    arrivesAt?: Date | null;
    pilotUserId?: string | null;
    excludeFlightId?: string | null;
  },
): Promise<ScheduleConflict[]> {
  authorize(actor, "fleet:read");
  const start = q.departsAt;
  const end = q.arrivesAt && q.arrivesAt > start ? q.arrivesAt : new Date(start.getTime() + DEFAULT_FLIGHT_MS);
  const before = new Date(start.getTime() - TURNAROUND_MS);
  const after = new Date(end.getTime() + TURNAROUND_MS);
  const notThis = q.excludeFlightId ? [ne(flights.id, q.excludeFlightId)] : [];
  const flightCols = {
    id: flights.id,
    departsAt: flights.departsAt,
    endsAt: sql<Date>`${flightEnd}`.mapWith((v: string | Date) => new Date(v)),
    fromAirport: flights.fromAirport,
    toAirport: flights.toAirport,
    registration: aircraft.registration,
    pilotName: pilot.name,
  };
  const overlapping = and(lt(flights.departsAt, after), sql`${flightEnd} > ${before}`, ne(flights.status, "cancelled"));
  const [planeFlights, jobs, blocks, pilotFlights] = await Promise.all([
    db
      .select(flightCols)
      .from(flights)
      .innerJoin(aircraft, eq(aircraft.id, flights.aircraftId))
      .leftJoin(pilot, eq(pilot.id, flights.pilotUserId))
      .where(and(eq(flights.aircraftId, q.aircraftId), overlapping, ...notThis))
      .orderBy(asc(flights.departsAt)),
    db
      .select({
        id: maintenanceEvents.id,
        title: maintenanceEvents.title,
        startsAt: maintenanceEvents.startsAt,
        endsAt: maintenanceEvents.endsAt,
        status: maintenanceEvents.status,
      })
      .from(maintenanceEvents)
      .where(
        and(
          eq(maintenanceEvents.aircraftId, q.aircraftId),
          inArray(maintenanceEvents.status, ["planned", "in_progress", "review"]),
          isNotNull(maintenanceEvents.startsAt),
          lt(maintenanceEvents.startsAt, new Date(end.getTime() + MAINTENANCE_LEAD_MS)),
          // An open job with no end keeps the aircraft; a planned one without an end takes a day.
          sql`coalesce(${maintenanceEvents.endsAt}, case when ${maintenanceEvents.status} = 'planned'
            then ${maintenanceEvents.startsAt} + interval '1 day' else 'infinity'::timestamptz end) > ${start}`,
        ),
      )
      .orderBy(asc(maintenanceEvents.startsAt)),
    db
      .select({
        id: availabilityBlocks.id,
        startsAt: availabilityBlocks.startsAt,
        endsAt: availabilityBlocks.endsAt,
        kind: availabilityBlocks.kind,
      })
      .from(availabilityBlocks)
      .where(
        and(
          eq(availabilityBlocks.aircraftId, q.aircraftId),
          ne(availabilityBlocks.kind, "available"),
          lt(availabilityBlocks.startsAt, end),
          gt(availabilityBlocks.endsAt, start),
        ),
      )
      .orderBy(asc(availabilityBlocks.startsAt)),
    q.pilotUserId
      ? db
          .select(flightCols)
          .from(flights)
          .innerJoin(aircraft, eq(aircraft.id, flights.aircraftId))
          .leftJoin(pilot, eq(pilot.id, flights.pilotUserId))
          .where(and(eq(flights.pilotUserId, q.pilotUserId), overlapping, ...notThis))
          .orderBy(asc(flights.departsAt))
      : Promise.resolve([]),
  ]);
  const asFlight = (kind: "flight" | "pilot") => (f: (typeof planeFlights)[number]) => ({
    kind,
    id: f.id,
    startsAt: f.departsAt,
    endsAt: f.endsAt,
    label: `${f.fromAirport} → ${f.toAirport}`,
    registration: f.registration,
    pilotName: f.pilotName,
  });
  const planeIds = new Set(planeFlights.map((f) => f.id));
  return [
    ...planeFlights.map(asFlight("flight")),
    ...jobs.map((j) => ({
      kind: "maintenance" as const,
      id: j.id,
      startsAt: j.startsAt!,
      endsAt: j.endsAt,
      label: j.title,
      registration: null,
      pilotName: null,
    })),
    ...blocks.map((b) => ({
      kind: "block" as const,
      id: b.id,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      label: b.kind,
      registration: null,
      pilotName: null,
    })),
    // The pilot's flight on this same aircraft is already listed once.
    ...pilotFlights.filter((f) => !planeIds.has(f.id)).map(asFlight("pilot")),
  ];
}

/* ---------- Telling the owner ---------- */

type FlightFacts = Pick<Flight, "id" | "aircraftId" | "fromAirport" | "toAirport" | "departsAt" | "shareId">;

/** What every flight notification carries, raw: the reader's own language writes it out. */
async function noticeBase(tx: Tx, f: FlightFacts) {
  const [plane] = await tx
    .select({ registration: aircraft.registration })
    .from(aircraft)
    .where(eq(aircraft.id, f.aircraftId));
  return {
    flightId: f.id,
    aircraft: plane?.registration ?? "",
    route: `${f.fromAirport} → ${f.toAirport}`,
    when: f.departsAt.toISOString(),
    whenTz: airportTimeZone(f.fromAirport),
  };
}

async function ownerOfShare(tx: Tx, shareId: string | null) {
  if (!shareId) return null;
  const [share] = await tx.select({ ownerId: shares.ownerId }).from(shares).where(eq(shares.id, shareId));
  return share?.ownerId ?? null;
}

/** Tells the owner a flight was booked on their share: confirmed (their request) or scheduled (by the team). */
async function noticeScheduled(tx: Tx, f: FlightFacts, type: "flight.confirmed" | "flight.scheduled") {
  const ownerId = await ownerOfShare(tx, f.shareId);
  if (!ownerId) return [];
  const data = await noticeBase(tx, f);
  return notifyOwnerMembers(tx, ownerId, type, data, {
    template: type === "flight.confirmed" ? "flightConfirmed" : "flightScheduled",
    path: `/flights/${f.id}`,
    vars: (locale) => ({ ...data, when: formatNotificationTime(f.departsAt, locale, data.whenTz) }),
  });
}

async function noticeCancelled(tx: Tx, f: FlightFacts, reason: string | null) {
  const ownerId = await ownerOfShare(tx, f.shareId);
  if (!ownerId) return [];
  const base = await noticeBase(tx, f);
  const data = { ...base, reason: reason ?? "", hasReason: reason ? "yes" : "no" };
  return notifyOwnerMembers(tx, ownerId, "flight.cancelled", data, {
    template: reason ? "flightCancelledReason" : "flightCancelled",
    path: `/flights/${f.id}`,
    vars: (locale) => ({ ...data, when: formatNotificationTime(f.departsAt, locale, base.whenTz) }),
  });
}

/**
 * A flight moved, or changed route or aircraft: its owner is told what it is
 * now and what it was. Moved to another owner's share, the first owner hears
 * it's off and the new one that it's booked.
 */
async function noticeChanged(tx: Tx, before: Flight, after: Flight) {
  if (before.shareId !== after.shareId)
    return [...(await noticeCancelled(tx, before, null)), ...(await noticeScheduled(tx, after, "flight.scheduled"))];
  const time = before.departsAt.getTime() !== after.departsAt.getTime();
  const route = before.fromAirport !== after.fromAirport || before.toAirport !== after.toAirport;
  const plane = before.aircraftId !== after.aircraftId;
  const changed = [time, route, plane].filter(Boolean).length;
  if (changed === 0) return [];
  const ownerId = await ownerOfShare(tx, after.shareId);
  if (!ownerId) return [];
  const now = await noticeBase(tx, after);
  const was = await noticeBase(tx, before);
  const what = changed > 1 ? "several" : time ? "time" : route ? "route" : "aircraft";
  const data = {
    ...now,
    what,
    beforeWhen: was.when,
    beforeWhenTz: was.whenTz,
    beforeRoute: was.route,
    beforeAircraft: was.aircraft,
  };
  return notifyOwnerMembers(tx, ownerId, "flight.changed", data, {
    template: "flightChanged",
    path: `/flights/${after.id}`,
    vars: (locale) => ({
      ...data,
      when: formatNotificationTime(after.departsAt, locale, now.whenTz),
      before: [
        time ? formatNotificationTime(before.departsAt, locale, was.whenTz) : null,
        route ? was.route : null,
        plane ? was.aircraft : null,
      ]
        .filter(Boolean)
        .join(" · "),
    }),
  });
}

/** Owners hear about flights still ahead of them; correcting history doesn't page anyone. */
const ahead = (f: { departsAt: Date }) => f.departsAt.getTime() > Date.now();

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
    await assertPilot(tx, input.pilotUserId);
    const [row] = await tx.insert(flights).values(input).returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.schedule",
      entityType: "flight",
      entityId: row!.id,
      after: { ...input, requestId: opts.requestId, leg: opts.requestId ? (opts.leg ?? "outbound") : undefined },
    });
    await emit(tx, "flight.scheduled", flightPayload(row!));
    const emails: PendingEmail[] = [];
    if (opts.requestId) {
      await markFlightRequestScheduled(tx, opts.requestId, row!, opts.leg);
      emails.push(...(await noticeScheduled(tx, row!, "flight.confirmed")));
    } else if (ahead(row!)) {
      // Booked by the team (on the phone, say): the owner still hears it from the portal.
      emails.push(...(await noticeScheduled(tx, row!, "flight.scheduled")));
    }
    return { row: row!, emails };
  });
  await sendPendingEmails(db, emails);
  return row;
}

/** Changes a scheduled flight. Completed and cancelled flights are history and can't be edited. */
export async function updateFlight(db: Db, actor: Actor, id: string, raw: FlightInput) {
  authorize(actor, "operations:write");
  const input = flightInput.parse(raw);
  const { row, emails } = await db.transaction(async (tx) => {
    const before = await lockFlight(tx, id);
    if (before.status !== "scheduled") throw new ConflictError("flight_not_scheduled");
    await assertAircraftAndShare(tx, input.aircraftId, input.shareId, input.departsAt);
    await assertPilot(tx, input.pilotUserId);
    const [row] = await tx.update(flights).set(input).where(eq(flights.id, id)).returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.update",
      entityType: "flight",
      entityId: id,
      before,
      after: input,
    });
    const emails = ahead(before) || ahead(row!) ? await noticeChanged(tx, before, row!) : [];
    return { row: row!, emails };
  });
  await sendPendingEmails(db, emails);
  return row;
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
  const { row, emails } = await db.transaction(async (tx) => {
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
    const emails =
      flight.status === "scheduled" && ahead(flight) ? await noticeCancelled(tx, flight, reason.trim() || null) : [];
    return { row, emails };
  });
  await sendPendingEmails(db, emails);
  return row;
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
  const [row] = await tx
    .update(flights)
    .set({ status: "cancelled", cancelReason: reason.trim() || null })
    .where(eq(flights.id, flight.id))
    .returning();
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
