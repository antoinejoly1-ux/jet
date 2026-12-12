/**
 * Flight requests: an owner asks for a flight from the portal instead of (or
 * as well as) calling. The request is a message in their thread with dispatch,
 * carrying the details as structured data so both sides see a card, and
 * dispatch plans the flight from it in one click. No separate table: the
 * thread already is the record of what was asked and answered.
 *
 * Lifecycle: requested → scheduled (every leg planned) | declined (with a
 * reason) | withdrawn (by the owner). A round trip stays "requested" until
 * its return leg is planned too, so the return can't be forgotten.
 */
import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db, Tx } from "@/lib/db";
import { aircraft, conversations, messages, owners, shares, type FlightRequestMeta } from "@/lib/db/schema";
import { authorize, can, type Actor } from "@/lib/auth/policy";
import { airport } from "@/lib/airports";
import { dayStart, type Period } from "@/lib/availability-days";
import { localeTag } from "@/lib/locale";
import { zonedDay, zonedLocalToUtc } from "@/lib/time";
import { recordAudit } from "./audit";
import { getAvailability } from "./availability";
import { postOwnerMessage } from "./messages";
import { notifyOwnerMembers, sendPendingEmails } from "./owner-notifications";
import { ConflictError, NotFoundError } from "./errors";

export type { FlightRequestMeta, MessageMeta } from "@/lib/db/schema";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{3,4}$/);
const clock = z
  .string()
  .regex(/^\d{2}:\d{2}$/)
  .optional()
  .or(z.literal("").transform(() => undefined));

export const flightRequestInput = z
  .object({
    shareId: z.string().uuid(),
    from: code,
    to: code,
    date: day,
    time: clock,
    returnDate: day.optional().or(z.literal("").transform(() => undefined)),
    returnTime: clock,
    passengers: z.coerce.number().int().min(1).max(19),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((r) => r.from !== r.to, { path: ["to"], message: "same_airport" })
  .refine((r) => !r.returnDate || r.returnDate >= r.date, { path: ["returnDate"], message: "return_before" })
  .refine(
    // Back the same day: the return leaves after the outbound.
    (r) => !r.returnDate || r.returnDate !== r.date || !r.time || !r.returnTime || r.returnTime > r.time,
    { path: ["returnTime"], message: "return_before" },
  );
export type FlightRequestInput = z.input<typeof flightRequestInput>;

export type FlightRequest = FlightRequestMeta & { id: string; createdAt: Date };

const isFlightRequest = sql`${messages.meta}->>'kind' = 'flight_request'`;
const isOpen = sql`${messages.meta}->>'status' = 'requested'`;

/** The request as a sentence, for notifications and anyone reading the thread as plain text. */
function summary(m: FlightRequestMeta, locale: "fr" | "en") {
  const date = (d: string) =>
    new Intl.DateTimeFormat(localeTag(locale), { day: "numeric", month: "long", timeZone: "UTC" }).format(
      new Date(`${d}T12:00:00Z`),
    );
  const at = (d: string, t: string | null | undefined) => (t ? `${date(d)} ${t}` : date(d));
  const route = `${m.from} → ${m.to}`;
  const back = m.returnDate
    ? locale === "fr"
      ? `, retour le ${at(m.returnDate, m.returnTime)}`
      : `, returning ${at(m.returnDate, m.returnTime)}`
    : "";
  const pax =
    locale === "fr"
      ? `${m.passengers} passager${m.passengers > 1 ? "s" : ""}`
      : `${m.passengers} passenger${m.passengers > 1 ? "s" : ""}`;
  const head = locale === "fr" ? "Demande de vol" : "Flight request";
  return `${head} · ${m.registration} · ${route} · ${at(m.date, m.time)}${back} · ${pax}${m.notes ? `\n${m.notes}` : ""}`;
}

/** The share an owner requests on: active, on a live aircraft. */
async function requestableShare(db: Db | Tx, shareId: string) {
  const [share] = await db
    .select({ ownerId: shares.ownerId, aircraftId: shares.aircraftId, registration: aircraft.registration })
    .from(shares)
    .innerJoin(aircraft, eq(aircraft.id, shares.aircraftId))
    .where(
      and(
        eq(shares.id, shareId),
        isNull(aircraft.deletedAt),
        or(isNull(shares.endsOn), gt(shares.endsOn, sql`current_date`)),
      ),
    );
  if (!share) throw new NotFoundError("share");
  return share;
}

/* ---------- Availability, for the sheet's warning and the hard stop on maintenance ---------- */

export type DayCheck = {
  /** What the aircraft is doing that day, worst first: maintenance outranks someone else's booking. */
  status: "free" | "mine" | "booked" | "maintenance";
  /** Maintenance covers the requested time (or the whole day when no time is given): the request is refused. */
  blocking: boolean;
  periods: Pick<Period, "kind" | "startsAt" | "endsAt" | "mine" | "label" | "ownerName">[];
};

function checkDay(periods: Period[], date: string, time: string | null | undefined): DayCheck {
  const start = dayStart(date);
  const nextDay = dayStart(new Date(Date.UTC(...ymd(date))).toISOString().slice(0, 10));
  const onDay = periods.filter((p) => p.startsAt < nextDay && p.endsAt > start);
  const rank = { free: 0, mine: 1, booked: 2, maintenance: 3 } as const;
  const statusOf = (p: Period) => (p.kind === "maintenance" ? "maintenance" : p.mine ? "mine" : "booked");
  const status = onDay.reduce<DayCheck["status"]>((s, p) => (rank[statusOf(p)] > rank[s] ? statusOf(p) : s), "free");
  const departs = time ? zonedLocalToUtc(`${date}T${time}`) : null;
  const blocking = onDay.some(
    (p) =>
      p.kind === "maintenance" &&
      (departs ? p.startsAt <= departs && p.endsAt > departs : p.startsAt <= start && p.endsAt >= nextDay),
  );
  return {
    status,
    blocking,
    periods: onDay.map(({ kind, startsAt, endsAt, mine, label, ownerName }) => ({
      kind,
      startsAt,
      endsAt,
      mine,
      label,
      ownerName,
    })),
  };
}

/** [year, monthIndex, day + 1] of "2026-12-20": the next day, for Date.UTC. */
function ymd(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return [y, m - 1, d + 1];
}

/**
 * What the owner's aircraft calendar says about the requested days: the same
 * source as the Calendar page, as the owner sees it (a co-owner's flight is
 * "booked", maintenance has no details).
 */
export async function checkRequestDates(
  db: Db,
  actor: Actor,
  q: { shareId: string; date: string; time?: string | null; returnDate?: string | null; returnTime?: string | null },
): Promise<{ outbound: DayCheck; return: DayCheck | null }> {
  const share = await requestableShare(db, q.shareId);
  authorize(actor, "fleet:read", { ownerIds: [share.ownerId] });
  const last = q.returnDate && q.returnDate > q.date ? q.returnDate : q.date;
  const from = dayStart(q.date);
  const to = dayStart(new Date(Date.UTC(...ymd(last))).toISOString().slice(0, 10));
  const { periods } = await getAvailability(db, actor, share.aircraftId, from, to, { ownerView: true });
  return {
    outbound: checkDay(periods, q.date, q.time),
    return: q.returnDate ? checkDay(periods, q.returnDate, q.returnTime) : null,
  };
}

/* ---------- The owner's side ---------- */

/** Refuses a request the aircraft can't fly (maintenance) and one the owner already sent. */
async function assertRequestable(
  db: Db,
  actor: Actor,
  meta: FlightRequestMeta,
  ownerId: string,
  exceptMessageId?: string,
) {
  if (meta.date < zonedDay(new Date())) throw new ConflictError("date_in_past");
  for (const c of [meta.from, meta.to]) if (!airport(c)) throw new ConflictError("unknown_airport");
  const dates = await checkRequestDates(db, actor, meta);
  if (dates.outbound.blocking || dates.return?.blocking) throw new ConflictError("aircraft_in_maintenance");
  // The same flight asked twice (a double tap, or forgetting it was sent) is one request.
  const same = await db
    .select({ id: messages.id })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        isFlightRequest,
        isOpen,
        sql`${messages.meta}->>'shareId' = ${meta.shareId}`,
        sql`${messages.meta}->>'from' = ${meta.from}`,
        sql`${messages.meta}->>'to' = ${meta.to}`,
        sql`${messages.meta}->>'date' = ${meta.date}`,
        sql`coalesce(${messages.meta}->>'time', '') = ${meta.time ?? ""}`,
        sql`coalesce(${messages.meta}->>'returnDate', '') = ${meta.returnDate ?? ""}`,
        sql`coalesce(${messages.meta}->>'returnTime', '') = ${meta.returnTime ?? ""}`,
        exceptMessageId ? sql`${messages.id} <> ${exceptMessageId}` : undefined,
      ),
    )
    .limit(1);
  if (same.length) throw new ConflictError("duplicate_request");
}

function metaFrom(
  input: z.output<typeof flightRequestInput>,
  share: { aircraftId: string; registration: string },
): FlightRequestMeta {
  return {
    kind: "flight_request",
    status: "requested",
    shareId: input.shareId,
    aircraftId: share.aircraftId,
    registration: share.registration,
    from: input.from,
    to: input.to,
    date: input.date,
    time: input.time ?? null,
    returnDate: input.returnDate ?? null,
    returnTime: input.returnDate ? (input.returnTime ?? null) : null,
    passengers: input.passengers,
    notes: input.notes || null,
  };
}

/** An owner (or an assistant who acts for them) asks dispatch for a flight on one of their shares. */
export async function requestFlight(db: Db, actor: Actor, raw: FlightRequestInput, locale: "fr" | "en" = "fr") {
  const input = flightRequestInput.parse(raw);
  const share = await requestableShare(db, input.shareId);
  authorize(actor, "messages:send", { ownerIds: [share.ownerId] });
  const meta = metaFrom(input, share);
  await assertRequestable(db, actor, meta, share.ownerId);
  return db.transaction(async (tx) => {
    const message = await postOwnerMessage(tx, actor, share.ownerId, { body: summary(meta, locale), meta });
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.request",
      entityType: "message",
      entityId: message.id,
      after: meta,
    });
    return message;
  });
}

/** Locks a request and the owner it belongs to; throws when it isn't a flight request. */
async function lockRequest(tx: Tx, messageId: string) {
  const [row] = await tx
    .select({ meta: messages.meta, ownerId: conversations.ownerId, conversationId: messages.conversationId })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(and(eq(messages.id, messageId), isFlightRequest))
    .for("update", { of: messages });
  if (!row?.meta) throw new NotFoundError("flight_request");
  return { ...row, meta: row.meta };
}

/** Untouched by dispatch: the owner may still change or withdraw it. */
const ownerMayChange = (m: FlightRequestMeta) => m.status === "requested" && !m.flightId;

/** The owner changes a request dispatch hasn't started planning. */
export async function updateFlightRequest(
  db: Db,
  actor: Actor,
  messageId: string,
  raw: FlightRequestInput,
  locale: "fr" | "en" = "fr",
) {
  const input = flightRequestInput.parse(raw);
  const share = await requestableShare(db, input.shareId);
  authorize(actor, "messages:send", { ownerIds: [share.ownerId] });
  const meta = metaFrom(input, share);
  await assertRequestable(db, actor, meta, share.ownerId, messageId);
  return db.transaction(async (tx) => {
    const before = await lockRequest(tx, messageId);
    authorize(actor, "messages:send", { ownerIds: [before.ownerId] });
    if (before.ownerId !== share.ownerId) throw new NotFoundError("share");
    if (!ownerMayChange(before.meta)) throw new ConflictError("request_not_open");
    const [row] = await tx
      .update(messages)
      .set({ meta, body: summary(meta, locale) })
      .where(eq(messages.id, messageId))
      .returning();
    await tx.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, before.conversationId));
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.request_update",
      entityType: "message",
      entityId: messageId,
      before: before.meta,
      after: meta,
    });
    return row!;
  });
}

/** The owner takes a request back before dispatch plans it. */
export async function withdrawFlightRequest(db: Db, actor: Actor, messageId: string) {
  return db.transaction(async (tx) => {
    const before = await lockRequest(tx, messageId);
    authorize(actor, "messages:send", { ownerIds: [before.ownerId] });
    if (!ownerMayChange(before.meta)) throw new ConflictError("request_not_open");
    const meta: FlightRequestMeta = { ...before.meta, status: "withdrawn", closedAt: new Date().toISOString() };
    await tx.update(messages).set({ meta }).where(eq(messages.id, messageId));
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.request_withdraw",
      entityType: "message",
      entityId: messageId,
      before: { status: before.meta.status },
      after: { status: "withdrawn" },
    });
    return meta;
  });
}

/**
 * The owner's requests still in play, for Home and Flights: everything waiting
 * for dispatch (even once its date has passed, so nothing vanishes silently),
 * and declined ones until their date, so the owner sees the answer and why.
 */
export async function listOpenFlightRequests(db: Db, actor: Actor): Promise<FlightRequest[]> {
  if (actor.ownerIds.length === 0) return [];
  authorize(actor, "owners:read", { ownerIds: actor.ownerIds });
  const rows = await db
    .select({ id: messages.id, meta: messages.meta, createdAt: messages.createdAt })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(
      and(
        inArray(conversations.ownerId, [...actor.ownerIds]),
        isFlightRequest,
        or(
          isOpen,
          and(sql`${messages.meta}->>'status' = 'declined'`, sql`${messages.meta}->>'date' >= ${zonedDay(new Date())}`),
        ),
      ),
    )
    .orderBy(asc(sql`${messages.meta}->>'date'`), desc(messages.createdAt));
  return rows.map((r) => ({ ...(r.meta as FlightRequestMeta), id: r.id, createdAt: r.createdAt }));
}

/* ---------- The team's side ---------- */

/**
 * How many owners' requests dispatch hasn't planned yet, for the navigation's badge on Flights
 * (the same count as the dashboard's « À traiter »). Zero for anyone who doesn't plan flights.
 */
export async function countPendingFlightRequests(db: Db, actor: Actor): Promise<number> {
  if (!can(actor, "operations:write")) return 0;
  authorize(actor, "operations:write");
  const [row] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(messages)
    .where(and(isFlightRequest, isOpen));
  return row?.n ?? 0;
}

/** The queue at the top of admin Flights: every open request, the most pressing first. */
export async function listPendingFlightRequests(db: Db, actor: Actor) {
  authorize(actor, "operations:write");
  const rows = await db
    .select({
      id: messages.id,
      meta: messages.meta,
      createdAt: messages.createdAt,
      conversationId: messages.conversationId,
      ownerName: owners.legalName,
    })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .innerJoin(owners, eq(owners.id, conversations.ownerId))
    .where(and(isFlightRequest, isOpen))
    .orderBy(asc(sql`${messages.meta}->>'date'`), asc(messages.createdAt));
  const today = zonedDay(new Date());
  return rows.map((r) => {
    const meta = r.meta as FlightRequestMeta;
    return {
      ...meta,
      id: r.id,
      createdAt: r.createdAt,
      conversationId: r.conversationId,
      ownerName: r.ownerName,
      /** Its date has passed with no answer: the owner deserves one, even if it's "no". */
      overdue: meta.date < today,
      /** The next leg to plan. */
      nextLeg: (meta.flightId ? "return" : "outbound") as "outbound" | "return",
    };
  });
}

/** One request, for staff planning it. */
export async function getFlightRequest(db: Db, actor: Actor, messageId: string) {
  authorize(actor, "operations:write");
  const [row] = await db
    .select({
      meta: messages.meta,
      ownerName: owners.legalName,
      createdAt: messages.createdAt,
      conversationId: messages.conversationId,
    })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .innerJoin(owners, eq(owners.id, conversations.ownerId))
    .where(eq(messages.id, messageId));
  if (row?.meta?.kind !== "flight_request") throw new NotFoundError("flight_request");
  return { ...row.meta, ownerName: row.ownerName, createdAt: row.createdAt, conversationId: row.conversationId };
}

export type RequestLeg = "outbound" | "return";

/**
 * Called inside scheduleFlight's transaction: the leg now has its flight.
 * Locked and checked, so a double click or two dispatchers can't plan the
 * same leg twice, and the flight must be billed to the share that asked.
 * Returns whether the request is now fully planned.
 */
export async function markFlightRequestScheduled(
  tx: Tx,
  messageId: string,
  flight: { id: string; shareId: string | null },
  leg: RequestLeg = "outbound",
) {
  const { meta, conversationId } = await lockRequest(tx, messageId);
  if (meta.status === "declined" || meta.status === "withdrawn") throw new ConflictError("request_not_open");
  if (meta.status !== "requested") throw new ConflictError("request_already_scheduled");
  if (flight.shareId !== meta.shareId) throw new ConflictError("request_share_mismatch");
  if (leg === "outbound" && meta.flightId) throw new ConflictError("request_already_scheduled");
  if (leg === "return" && (!meta.returnDate || !meta.flightId)) throw new ConflictError("request_leg_not_ready");
  if (leg === "return" && meta.returnFlightId) throw new ConflictError("request_already_scheduled");
  const done = leg === "return" || !meta.returnDate;
  const next: FlightRequestMeta = {
    ...meta,
    ...(leg === "outbound" ? { flightId: flight.id } : { returnFlightId: flight.id }),
    ...(done ? { status: "scheduled" as const, closedAt: new Date().toISOString() } : {}),
  };
  await tx.update(messages).set({ meta: next }).where(eq(messages.id, messageId));
  return { id: messageId, conversationId, done };
}

export const declineInput = z.object({ reason: z.string().trim().min(2).max(500) });

/** Dispatch can't do it: the request closes with a reason the owner reads, in the app and by email. */
export async function declineFlightRequest(db: Db, actor: Actor, messageId: string, raw: { reason: string }) {
  authorize(actor, "operations:write");
  const { reason } = declineInput.parse(raw);
  const emails = await db.transaction(async (tx) => {
    const before = await lockRequest(tx, messageId);
    if (before.meta.status !== "requested") throw new ConflictError("request_not_open");
    const meta: FlightRequestMeta = {
      ...before.meta,
      status: "declined",
      declineReason: reason,
      closedAt: new Date().toISOString(),
    };
    await tx.update(messages).set({ meta }).where(eq(messages.id, messageId));
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "flight.request_decline",
      entityType: "message",
      entityId: messageId,
      before: { status: before.meta.status },
      after: { status: "declined", reason },
    });
    return notifyOwnerMembers(
      tx,
      before.ownerId,
      "flight.declined",
      (locale) => ({
        aircraft: meta.registration,
        route: `${meta.from} → ${meta.to}`,
        when: new Intl.DateTimeFormat(localeTag(locale), { day: "numeric", month: "long", timeZone: "UTC" }).format(
          new Date(`${meta.date}T12:00:00Z`),
        ),
        reason,
      }),
      { template: "flightDeclined", path: "/flights" },
    );
  });
  await sendPendingEmails(db, emails);
}
