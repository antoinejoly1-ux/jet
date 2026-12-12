/**
 * Maintenance events. Planned → in progress → in review (the work is checked
 * and signed off) → done, or cancelled. Done comes only from review, approved
 * by someone other than whoever sent the work there (four eyes); work that is
 * already finished goes Planned → In review, and its start is still recorded.
 * Starting work puts the aircraft in maintenance, and it stays there through
 * the review; finishing, cancelling or deleting the last open job makes it
 * available again. Planned windows block availability.
 */
import "server-only";
import { and, desc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db, Tx } from "@/lib/db";
import { aircraft, auditLog, maintenanceEvents, shares, user } from "@/lib/db/schema";
import { authorize, type Actor } from "@/lib/auth/policy";
import { maintenanceInput, type MaintenanceInput } from "@/lib/validation/operations";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { recordAudit } from "./audit";
import { emit } from "./outbox";
import { notifyOwnerMembers, sendPendingEmails, type PendingEmail } from "./owner-notifications";
import { ConflictError, NotFoundError } from "./errors";
import { localeTag } from "@/lib/locale";

export type MaintenanceStatus = (typeof maintenanceEvents.$inferSelect)["status"];

/** Which status each status may move to. */
export const NEXT_STATUS: Record<MaintenanceStatus, readonly MaintenanceStatus[]> = {
  planned: ["in_progress", "review", "cancelled"],
  in_progress: ["review", "cancelled"],
  review: ["done", "in_progress", "cancelled"],
  done: [],
  cancelled: [],
};

const columns = {
  id: maintenanceEvents.id,
  aircraftId: maintenanceEvents.aircraftId,
  registration: aircraft.registration,
  model: aircraft.model,
  photoFileId: aircraft.photoFileId,
  type: maintenanceEvents.type,
  title: maintenanceEvents.title,
  dueOn: maintenanceEvents.dueOn,
  startsAt: maintenanceEvents.startsAt,
  endsAt: maintenanceEvents.endsAt,
  status: maintenanceEvents.status,
  notes: maintenanceEvents.notes,
  source: maintenanceEvents.source,
  reviewRequestedBy: maintenanceEvents.reviewRequestedBy,
  reviewRequestedAt: maintenanceEvents.reviewRequestedAt,
  approvedBy: maintenanceEvents.approvedBy,
  approvedAt: maintenanceEvents.approvedAt,
};

const soonestFirst = sql`coalesce(${maintenanceEvents.startsAt}, ${maintenanceEvents.dueOn}::timestamptz) asc nulls last`;

/** Open jobs first (soonest first), then the latest finished ones. */
export async function listMaintenance(db: Db, actor: Actor, opts: { aircraftId?: string } = {}) {
  authorize(actor, "fleet:read");
  const scope = and(
    isNull(aircraft.deletedAt),
    opts.aircraftId ? eq(maintenanceEvents.aircraftId, opts.aircraftId) : undefined,
  );
  const q = () =>
    db.select(columns).from(maintenanceEvents).innerJoin(aircraft, eq(aircraft.id, maintenanceEvents.aircraftId));
  const [open, closed] = await Promise.all([
    q()
      .where(and(scope, inArray(maintenanceEvents.status, ["planned", "in_progress", "review"])))
      .orderBy(soonestFirst),
    q()
      .where(and(scope, inArray(maintenanceEvents.status, ["done", "cancelled"])))
      .orderBy(desc(maintenanceEvents.updatedAt))
      .limit(50),
  ]);
  return { open, closed };
}

export async function getMaintenance(db: Db, actor: Actor, id: string) {
  authorize(actor, "fleet:read");
  const [row] = await db
    .select(columns)
    .from(maintenanceEvents)
    .innerJoin(aircraft, eq(aircraft.id, maintenanceEvents.aircraftId))
    .where(eq(maintenanceEvents.id, id));
  if (!row) throw new NotFoundError("maintenance");
  return row;
}

export async function planMaintenance(db: Db, actor: Actor, raw: MaintenanceInput) {
  authorize(actor, "operations:write");
  const input = maintenanceInput.parse(raw);
  const { row, emails } = await db.transaction(async (tx) => {
    const [plane] = await tx
      .select({ id: aircraft.id, registration: aircraft.registration })
      .from(aircraft)
      .where(and(eq(aircraft.id, input.aircraftId), isNull(aircraft.deletedAt)));
    if (!plane) throw new NotFoundError("aircraft");
    const [row] = await tx.insert(maintenanceEvents).values(input).returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "maintenance.plan",
      entityType: "maintenance",
      entityId: row.id,
      after: input,
    });
    await emit(tx, "maintenance.planned", {
      maintenanceId: row.id,
      aircraftId: row.aircraftId,
      type: row.type,
      title: row.title,
      startsAt: row.startsAt?.toISOString() ?? null,
      endsAt: row.endsAt?.toISOString() ?? null,
      dueOn: row.dueOn,
    });
    // Owners hear when their aircraft will be out of service, not what the work is.
    const emails: PendingEmail[] = [];
    if (input.startsAt) {
      const holders = await tx
        .selectDistinct({ ownerId: shares.ownerId })
        .from(shares)
        .where(and(eq(shares.aircraftId, input.aircraftId), activeShare()));
      const startsAt = input.startsAt;
      // Each owner reads the date in their own language.
      const when = (locale: "fr" | "en") =>
        new Intl.DateTimeFormat(localeTag(locale), { timeZone: OPERATOR_TIME_ZONE, dateStyle: "long" }).format(
          startsAt,
        );
      for (const h of holders)
        emails.push(
          ...(await notifyOwnerMembers(
            tx,
            h.ownerId,
            "maintenance.planned",
            // The day, raw: each reader's language writes it out (see notificationValues).
            { aircraft: plane.registration, when: zonedDay(startsAt) },
            {
              template: "maintenancePlanned",
              path: "/aircraft",
              vars: (locale) => ({ aircraft: plane.registration, when: when(locale) }),
            },
          )),
        );
    }
    return { row, emails };
  });
  await sendPendingEmails(db, emails);
  return row;
}

const activeShare = () => or(isNull(shares.endsOn), gt(shares.endsOn, sql`current_date`));

/** Edits an open job. The aircraft can't change; finished jobs are history. */
export async function updateMaintenance(db: Db, actor: Actor, id: string, raw: MaintenanceInput) {
  authorize(actor, "operations:write");
  const input = maintenanceInput.parse(raw);
  return db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (before.status === "done" || before.status === "cancelled") throw new ConflictError("maintenance_closed");
    if (before.aircraftId !== input.aircraftId) throw new ConflictError("maintenance_aircraft_fixed");
    const [row] = await tx.update(maintenanceEvents).set(input).where(eq(maintenanceEvents.id, id)).returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "maintenance.update",
      entityType: "maintenance",
      entityId: id,
      before,
      after: input,
    });
    return row;
  });
}

export async function setMaintenanceStatus(db: Db, actor: Actor, id: string, status: MaintenanceStatus) {
  authorize(actor, "operations:write");
  return db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (status === "done") await assertSecondPair(tx, actor, before);
    const row = await applyMaintenanceStatus(tx, before, status, actor.id);
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "maintenance.status",
      entityType: "maintenance",
      entityId: id,
      before: trail(before),
      after: trail(row),
    });
    return row;
  });
}

/** What a status change records, so it can be undone exactly. */
const trail = (r: typeof maintenanceEvents.$inferSelect) => ({
  status: r.status,
  startsAt: r.startsAt,
  endsAt: r.endsAt,
  reviewRequestedBy: r.reviewRequestedBy,
  reviewRequestedAt: r.reviewRequestedAt,
});

/** How long the board offers « Undo » after a move. The service allows a little more, for slow networks. */
export const UNDO_WINDOW_MS = 60_000;

/**
 * Undoes a move just made on the board (start, send to review, send back), by the same person,
 * within a minute: the job returns to where it was, with the dates it had. An approval is never
 * undone here: Done is confirmed before it happens.
 */
export async function undoMaintenanceStatus(db: Db, actor: Actor, id: string) {
  authorize(actor, "operations:write");
  return db.transaction(async (tx) => {
    const current = await lock(tx, id);
    const [last] = await tx
      .select({
        action: auditLog.action,
        by: auditLog.actorUserId,
        at: auditLog.createdAt,
        before: auditLog.before,
        after: auditLog.after,
      })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.entityType, "maintenance"),
          eq(auditLog.entityId, id),
          inArray(auditLog.action, ["maintenance.status", "maintenance.status_undo"]),
        ),
      )
      .orderBy(desc(auditLog.createdAt))
      .limit(1);
    type Trail = { status: MaintenanceStatus; startsAt: string | null; endsAt: string | null } & {
      reviewRequestedBy?: string | null;
      reviewRequestedAt?: string | null;
    };
    const was = last?.before as Trail | undefined;
    const now = (last?.after as Trail | undefined)?.status;
    const undoable =
      last &&
      was &&
      // An undo is final: undoing it again would be a redo nobody asked for.
      last.action === "maintenance.status" &&
      last.by === actor.id &&
      now === current.status &&
      Date.now() - last.at.getTime() < UNDO_WINDOW_MS * 2 &&
      current.status !== "done" &&
      current.status !== "cancelled" &&
      was.status !== "done" &&
      was.status !== "cancelled";
    if (!undoable) throw new ConflictError("maintenance_undo_expired");
    const date = (v: string | null | undefined) => (v ? new Date(v) : null);
    const [row] = await tx
      .update(maintenanceEvents)
      .set({
        status: was.status,
        startsAt: date(was.startsAt),
        endsAt: date(was.endsAt),
        reviewRequestedBy: was.reviewRequestedBy ?? null,
        reviewRequestedAt: date(was.reviewRequestedAt),
      })
      .where(eq(maintenanceEvents.id, id))
      .returning();
    await syncAircraftStatus(tx, current.aircraftId);
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "maintenance.status_undo",
      entityType: "maintenance",
      entityId: id,
      before: trail(current),
      after: trail(row!),
    });
    return row!;
  });
}

/**
 * Deletes a job entered by mistake. Finished work is history and stays;
 * jobs synced from CAMP are removed there (the next sync would bring them
 * back). The audit keeps the whole row, and the aircraft returns to service
 * if this was its last open job.
 */
export async function deleteMaintenance(db: Db, actor: Actor, id: string) {
  authorize(actor, "operations:write");
  return db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (before.status === "done") throw new ConflictError("maintenance_closed");
    if (before.source !== "manual") throw new ConflictError("maintenance_is_synced");
    await tx.delete(maintenanceEvents).where(eq(maintenanceEvents.id, id));
    await syncAircraftStatus(tx, before.aircraftId);
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "maintenance.delete",
      entityType: "maintenance",
      entityId: id,
      before,
    });
  });
}

/** Anyone else on the team who could sign the work off (admin, finance or dispatch). */
async function anotherApprover(db: Db | Tx, userId: string | null) {
  const [other] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(inArray(user.staffRole, ["admin", "finance", "dispatcher"]), userId ? ne(user.id, userId) : undefined))
    .limit(1);
  return Boolean(other);
}

/**
 * Four eyes: Done only from review, and whoever sent the work to review doesn't approve it
 * too, unless nobody else on the team could (no other admin, finance or dispatch login).
 */
async function assertSecondPair(tx: Tx, actor: Actor, job: typeof maintenanceEvents.$inferSelect) {
  if (job.status !== "review") throw new ConflictError("maintenance_needs_review");
  if (job.reviewRequestedBy !== actor.id) return;
  if (await anotherApprover(tx, actor.id)) throw new ConflictError("maintenance_self_review");
}

export type SignOff = {
  /** Who sent the work to review, and when. */
  sentBy: string | null;
  sentAt: Date | null;
  /** This person sent it, so someone else approves it. */
  mine: boolean;
  /** This person may approve it: they didn't send it, or nobody else on the team could. */
  canApprove: boolean;
  /** Who signed it off, once done. */
  approvedBy: string | null;
  approvedAt: Date | null;
};

/** Who sent each job to review and who approved it, by name, as the board shows on its cards. */
export async function reviewSignOff(db: Db, actor: Actor, ids: string[]) {
  authorize(actor, "fleet:read");
  const out = new Map<string, SignOff>();
  if (!ids.length) return out;
  const approver = alias(user, "approver");
  const rows = await db
    .select({
      id: maintenanceEvents.id,
      by: maintenanceEvents.reviewRequestedBy,
      at: maintenanceEvents.reviewRequestedAt,
      name: user.name,
      approvedBy: approver.name,
      approvedAt: maintenanceEvents.approvedAt,
    })
    .from(maintenanceEvents)
    .leftJoin(user, eq(user.id, maintenanceEvents.reviewRequestedBy))
    .leftJoin(approver, eq(approver.id, maintenanceEvents.approvedBy))
    .where(inArray(maintenanceEvents.id, ids));
  const someoneElse = await anotherApprover(db, actor.id);
  for (const r of rows) {
    const mine = r.by === actor.id;
    out.set(r.id, {
      sentBy: r.name,
      sentAt: r.at,
      mine,
      canApprove: !mine || !someoneElse,
      approvedBy: r.approvedBy,
      approvedAt: r.approvedAt,
    });
  }
  return out;
}

async function lock(tx: Tx, id: string) {
  const [row] = await tx.select().from(maintenanceEvents).where(eq(maintenanceEvents.id, id)).for("update");
  if (!row) throw new NotFoundError("maintenance");
  return row;
}

/**
 * Moves a locked job to a new status and keeps the aircraft's status in step.
 * Shared by the back office and the scheduling sync.
 */
export async function applyMaintenanceStatus(
  tx: Tx,
  event: typeof maintenanceEvents.$inferSelect,
  status: MaintenanceStatus,
  byUserId: string | null = null,
) {
  if (!NEXT_STATUS[event.status].includes(status)) throw new ConflictError("invalid_transition");
  const now = new Date();
  const started = status === "in_progress" || status === "review" || status === "done";
  // Skipping « In progress » (Planned → Review): the work happened, so it
  // started by now at the latest, even if the planned window was later.
  const skipped = event.status === "planned" && status === "review";
  const [row] = await tx
    .update(maintenanceEvents)
    .set({
      status,
      // Record when work actually started and ended, unless the planner already said.
      startsAt: started && (!event.startsAt || (skipped && event.startsAt > now)) ? now : event.startsAt,
      endsAt: status === "done" && (!event.endsAt || event.endsAt > now) ? now : event.endsAt,
      // Who sent it to review stays on the job until it's approved or sent back.
      ...(status === "review"
        ? { reviewRequestedBy: byUserId, reviewRequestedAt: now }
        : status === "in_progress"
          ? { reviewRequestedBy: null, reviewRequestedAt: null }
          : {}),
      ...(status === "done" ? { approvedBy: byUserId, approvedAt: now } : {}),
    })
    .where(eq(maintenanceEvents.id, event.id))
    .returning();
  await syncAircraftStatus(tx, event.aircraftId);
  return row!;
}

/** In maintenance while any job is in progress; back to available when the last one closes. */
export async function syncAircraftStatus(tx: Tx, aircraftId: string) {
  const [plane] = await tx
    .select({ status: aircraft.status })
    .from(aircraft)
    .where(eq(aircraft.id, aircraftId))
    .for("update");
  if (!plane || plane.status === "inactive") return;
  const [open] = await tx
    .select({ id: maintenanceEvents.id })
    .from(maintenanceEvents)
    .where(
      and(eq(maintenanceEvents.aircraftId, aircraftId), inArray(maintenanceEvents.status, ["in_progress", "review"])),
    )
    .limit(1);
  if (open && plane.status !== "maintenance")
    await tx.update(aircraft).set({ status: "maintenance" }).where(eq(aircraft.id, aircraftId));
  if (!open && plane.status === "maintenance")
    await tx.update(aircraft).set({ status: "available" }).where(eq(aircraft.id, aircraftId));
}
