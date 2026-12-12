import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, type Actor } from "@/lib/auth/policy";
import type { Db } from "@/lib/db";
import { auditLog, maintenanceEvents, messages, notifications, ownerMembers, user } from "@/lib/db/schema";
import type { Email } from "@/lib/email/send";
import { addShare, createAircraft } from "@/lib/services/aircraft";
import {
  checkRequestDates,
  countPendingFlightRequests,
  declineFlightRequest,
  getFlightRequest,
  listOpenFlightRequests,
  listPendingFlightRequests,
  requestFlight,
  updateFlightRequest,
  withdrawFlightRequest,
} from "@/lib/services/flight-requests";
import { scheduleFlight } from "@/lib/services/flights";
import { getOwnerThread } from "@/lib/services/messages";
import { createOwner } from "@/lib/services/owners";
import { zonedLocalToUtc } from "@/lib/time";
import { createTestDb } from "../support/db";

const sent: Email[] = [];
vi.mock("@/lib/email/send", () => ({ sendEmail: async (e: Email) => void sent.push(e) }));

const t = createTestDb();
const db = t.db as unknown as Db;
let admin: Actor;
let dispatcher: Actor;
let anne: Actor;
let viewer: Actor;
let ownerId: string;
let shareId: string;
let planeId: string;

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function staff(role: "admin" | "dispatcher") {
  const [u] = await db
    .insert(user)
    .values({ name: role, email: `${role}@jet.test`, emailVerified: true, staffRole: role })
    .returning();
  return { id: u!.id, staffRole: role, ownerIds: [] } satisfies Actor;
}

async function member(name: string, role: "owner" | "read_only", locale: "fr" | "en" = "fr") {
  const [u] = await db
    .insert(user)
    .values({ name, email: `${name.toLowerCase()}@example.com`, emailVerified: true, locale })
    .returning();
  await db.insert(ownerMembers).values({ ownerId, userId: u!.id, role });
  return {
    id: u!.id,
    staffRole: null,
    ownerIds: [ownerId],
    actingOwnerIds: role === "read_only" ? [] : [ownerId],
  } satisfies Actor;
}

const request = (over: Record<string, unknown> = {}) => ({
  shareId,
  from: "cyhu",
  to: "KTEB",
  date: inDays(10),
  time: "08:30",
  passengers: "3",
  notes: "Traiteur pour trois",
  ...over,
});

beforeAll(t.setup);
afterAll(t.close);
beforeEach(async () => {
  await t.reset();
  sent.length = 0;
  admin = await staff("admin");
  dispatcher = await staff("dispatcher");
  planeId = (await createAircraft(db, admin, { registration: "C-GJTA", model: "PC-12", status: "available" })).id;
  ownerId = (await createOwner(db, admin, { type: "person", legalName: "Anne", locale: "fr" })).id;
  shareId = (await addShare(db, admin, planeId, { ownerId, percent: 50, startsOn: "2025-01-01", annualHours: "40" }))
    .id;
  anne = await member("Anne", "owner", "en");
  viewer = await member("Lise", "read_only");
});

describe("flight requests", () => {
  it("an owner asks for a flight: a card in the thread, dispatch told, audited", async () => {
    const message = await requestFlight(db, anne, request(), "fr");
    const { messages } = await getOwnerThread(db, anne, ownerId);
    expect(messages[0]!.meta).toMatchObject({
      kind: "flight_request",
      status: "requested",
      registration: "C-GJTA",
      from: "CYHU",
      to: "KTEB",
      time: "08:30",
      passengers: 3,
    });
    expect(messages[0]!.body).toContain("CYHU → KTEB");
    const told = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, dispatcher.id), eq(notifications.type, "message.from_owner")));
    expect(told).toHaveLength(1);
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, message.id));
    expect(audit[0]).toMatchObject({ action: "flight.request", actorUserId: anne.id });
    expect((await listOpenFlightRequests(db, anne)).map((r) => r.id)).toEqual([message.id]);
  });

  it("refuses read-only logins, past dates, unknown airports and a return before the outbound", async () => {
    await expect(requestFlight(db, viewer, request())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(requestFlight(db, anne, request({ date: "2020-01-01" }))).rejects.toMatchObject({
      code: "date_in_past",
    });
    await expect(requestFlight(db, anne, request({ to: "ZZZZ" }))).rejects.toMatchObject({ code: "unknown_airport" });
    await expect(requestFlight(db, anne, request({ to: "CYHU" }))).rejects.toThrow();
    await expect(requestFlight(db, anne, request({ returnDate: inDays(2) }))).rejects.toThrow();
  });

  it("dispatch plans it: the request closes and the owner is told in their language", async () => {
    const message = await requestFlight(db, anne, request());
    const meta = await getFlightRequest(db, dispatcher, message.id);
    await expect(getFlightRequest(db, anne, message.id)).rejects.toBeInstanceOf(ForbiddenError);

    const flight = await scheduleFlight(
      db,
      dispatcher,
      {
        aircraftId: meta.aircraftId,
        shareId: meta.shareId,
        fromAirport: meta.from,
        toAirport: meta.to,
        departsAt: `${meta.date}T${meta.time}`,
        arrivesAt: "",
      },
      { requestId: message.id },
    );
    expect(await getFlightRequest(db, dispatcher, message.id)).toMatchObject({
      status: "scheduled",
      flightId: flight.id,
    });
    expect(await listOpenFlightRequests(db, anne)).toEqual([]);
    const confirmed = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, anne.id), eq(notifications.type, "flight.confirmed")));
    expect(confirmed[0]!.data).toMatchObject({ aircraft: "C-GJTA", route: "CYHU → KTEB" });
    expect(sent.find((e) => e.to === "anne@example.com")?.subject).toBe("Your flight CYHU → KTEB is scheduled");
  });

  const plan = (
    meta: Awaited<ReturnType<typeof getFlightRequest>> & { id: string },
    leg: "outbound" | "return",
    over = {},
  ) =>
    scheduleFlight(
      db,
      dispatcher,
      {
        aircraftId: meta.aircraftId,
        shareId: meta.shareId,
        fromAirport: leg === "outbound" ? meta.from : meta.to,
        toAirport: leg === "outbound" ? meta.to : meta.from,
        departsAt: leg === "outbound" ? `${meta.date}T${meta.time}` : `${meta.returnDate}T${meta.returnTime}`,
        arrivesAt: "",
        ...over,
      },
      { requestId: meta.id, leg },
    );
  const withId = async (id: string) => ({ ...(await getFlightRequest(db, dispatcher, id)), id });

  it("refuses an exact duplicate of an open request, but not a changed one", async () => {
    await requestFlight(db, anne, request());
    await expect(requestFlight(db, anne, request())).rejects.toMatchObject({ code: "duplicate_request" });
    await expect(requestFlight(db, anne, request({ time: "10:00" }))).resolves.toBeTruthy();
  });

  it("warns about a booked day and refuses one the aircraft spends in maintenance", async () => {
    const day = inDays(12);
    await db.insert(maintenanceEvents).values({
      aircraftId: planeId,
      type: "inspection",
      title: "Inspection",
      startsAt: zonedLocalToUtc(`${day}T00:00`)!,
      endsAt: zonedLocalToUtc(`${inDays(13)}T12:00`)!,
      status: "planned",
    });
    const check = await checkRequestDates(db, anne, { shareId, date: day, time: "09:00" });
    expect(check.outbound).toMatchObject({ status: "maintenance", blocking: true });
    await expect(requestFlight(db, anne, request({ date: day }))).rejects.toMatchObject({
      code: "aircraft_in_maintenance",
    });

    // Someone else's flight that day is a warning only.
    const other = (
      await addShare(db, admin, planeId, {
        ownerId: (await createOwner(db, admin, { type: "person", legalName: "Paul", locale: "fr" })).id,
        percent: 25,
        startsOn: "2025-01-01",
        annualHours: "20",
      })
    ).id;
    await scheduleFlight(db, dispatcher, {
      aircraftId: planeId,
      shareId: other,
      fromAirport: "CYHU",
      toAirport: "KPBI",
      departsAt: `${inDays(10)}T08:00`,
      arrivesAt: `${inDays(10)}T12:00`,
    });
    const booked = await checkRequestDates(db, anne, { shareId, date: inDays(10), time: "08:30" });
    expect(booked.outbound).toMatchObject({ status: "booked", blocking: false });
    await expect(requestFlight(db, anne, request())).resolves.toBeTruthy();
  });

  it("lets the owner change or withdraw a request until dispatch plans it", async () => {
    const message = await requestFlight(db, anne, request());
    await updateFlightRequest(db, anne, message.id, request({ to: "KPBI", passengers: "4" }));
    expect(await getFlightRequest(db, dispatcher, message.id)).toMatchObject({ to: "KPBI", passengers: 4 });
    await expect(updateFlightRequest(db, viewer, message.id, request())).rejects.toBeInstanceOf(ForbiddenError);

    await withdrawFlightRequest(db, anne, message.id);
    expect(await getFlightRequest(db, dispatcher, message.id)).toMatchObject({ status: "withdrawn" });
    expect(await listOpenFlightRequests(db, anne)).toEqual([]);
    expect(await countPendingFlightRequests(db, dispatcher)).toBe(0);
    await expect(withdrawFlightRequest(db, anne, message.id)).rejects.toMatchObject({ code: "request_not_open" });
    const meta = await withId(message.id);
    await expect(plan(meta, "outbound")).rejects.toMatchObject({ code: "request_not_open" });
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, message.id));
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(["flight.request", "flight.request_update", "flight.request_withdraw"]),
    );
  });

  it("a round trip stays open until both legs are planned, and no leg is planned twice", async () => {
    const message = await requestFlight(
      db,
      anne,
      request({ returnDate: inDays(12), returnTime: "17:00", passengers: "2" }),
    );
    const meta = await withId(message.id);
    await expect(plan(meta, "return")).rejects.toMatchObject({ code: "request_leg_not_ready" });
    // Billed to someone else: refused, the request stays the owner's.
    await expect(plan(meta, "outbound", { shareId: "" })).rejects.toMatchObject({ code: "request_share_mismatch" });

    const out = await plan(meta, "outbound");
    expect(await getFlightRequest(db, dispatcher, message.id)).toMatchObject({ status: "requested", flightId: out.id });
    expect((await listPendingFlightRequests(db, dispatcher))[0]).toMatchObject({ id: message.id, nextLeg: "return" });
    // The owner can't change it any more, and a second click doesn't plan the outbound twice.
    await expect(updateFlightRequest(db, anne, message.id, request())).rejects.toMatchObject({
      code: "request_not_open",
    });
    await expect(plan(meta, "outbound")).rejects.toMatchObject({ code: "request_already_scheduled" });

    const back = await plan(meta, "return");
    expect(await getFlightRequest(db, dispatcher, message.id)).toMatchObject({
      status: "scheduled",
      flightId: out.id,
      returnFlightId: back.id,
    });
    await expect(plan(meta, "return")).rejects.toMatchObject({ code: "request_already_scheduled" });
    expect(await countPendingFlightRequests(db, dispatcher)).toBe(0);
    const confirmed = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, anne.id), eq(notifications.type, "flight.confirmed")));
    expect(confirmed).toHaveLength(2);
  });

  it("dispatch declines with a reason: the owner sees it and is told, in the app and by email", async () => {
    const message = await requestFlight(db, anne, request());
    await expect(declineFlightRequest(db, dispatcher, message.id, { reason: "" })).rejects.toThrow();
    await expect(declineFlightRequest(db, anne, message.id, { reason: "Non" })).rejects.toBeInstanceOf(ForbiddenError);
    await declineFlightRequest(db, dispatcher, message.id, { reason: "The aircraft is booked that day." });
    expect(await listOpenFlightRequests(db, anne)).toMatchObject([
      { id: message.id, status: "declined", declineReason: "The aircraft is booked that day." },
    ]);
    expect(await listPendingFlightRequests(db, dispatcher)).toEqual([]);
    const told = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, anne.id), eq(notifications.type, "flight.declined")));
    expect(told[0]!.data).toMatchObject({ route: "CYHU → KTEB", reason: "The aircraft is booked that day." });
    expect(sent.find((e) => e.to === "anne@example.com")?.subject).toBe("We can't schedule your flight CYHU → KTEB");
    await expect(declineFlightRequest(db, dispatcher, message.id, { reason: "Again" })).rejects.toMatchObject({
      code: "request_not_open",
    });
    await expect(plan(await withId(message.id), "outbound")).rejects.toMatchObject({ code: "request_not_open" });
  });

  it("a request whose date passed without an answer stays in the queue as needing one", async () => {
    const message = await requestFlight(db, anne, request());
    const [row] = await db.select({ meta: messages.meta }).from(messages).where(eq(messages.id, message.id));
    await db
      .update(messages)
      .set({ meta: { ...row!.meta!, date: "2020-01-01" } })
      .where(eq(messages.id, message.id));
    expect(await listPendingFlightRequests(db, dispatcher)).toMatchObject([{ id: message.id, overdue: true }]);
    expect(await listOpenFlightRequests(db, anne)).toHaveLength(1);
  });
});
