/**
 * Maintenance events. Planned → in progress → in review (the work is checked
 * and signed off) → done, or cancelled. A job may skip ahead (Planned → Done
 * for work that's already finished); its start and end are still recorded.
 * Starting work puts the aircraft in maintenance, and it stays there through
 * the review; finishing, cancelling or deleting the last open job makes it
 * available again. Planned windows block availability.
 */
import "server-only";
import { and, desc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Db, Tx } from "@/lib/db";
import { aircraft, auditLog, maintenanceEvents, shares, user } from "@/lib/db/schema";
import { authorize, type Actor } from "@/lib/auth/policy";
import { maintenanceInput, type MaintenanceInput } from "@/lib/validation/operations";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { recordAudit } from "./audit";
import { emit } from "./outbox";
import { notifyOwnerMembers, sendPendingEmails, type PendingEmail } from "./owner-notifications";
import { ConflictError, NotFoundError } from "./errors";
import { localeTag } from "@/lib/locale";

export type MaintenanceStatus = (typeof maintenanceEvents.$inferSelect)["status"];

/** Which status each status may move to. */
export const NEXT_STATUS: Record<MaintenanceStatus, readonly MaintenanceStatus[]> = {
  planned: ["in_progress", "review", "done", "cancelled"],
  in_progress: ["review", "done", "cancelled"],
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
            (locale) => ({ aircraft: plane.registration, when: when(locale) }),
            { template: "maintenancePlanned", path: "/aircraft" },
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
    if (before.status === "review" && status === "done") await assertSecondPair(tx, actor, id);
    const row = await applyMaintenanceStatus(tx, before, status);
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "maintenance.status",
      entityType: "maintenance",
      entityId: id,
      before: { status: before.status, startsAt: before.startsAt, endsAt: before.endsAt },
      after: { status, startsAt: row.startsAt, endsAt: row.endsAt },
    });
    return row;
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

/**
 * Four eyes: whoever sent the work to review doesn't approve it too, unless
 * nobody else on the team could (no other admin, finance or dispatch login).
 */
async function assertSecondPair(tx: Tx, actor: Actor, id: string) {
  const [sent] = await tx
    .select({ by: auditLog.actorUserId })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.entityType, "maintenance"),
        eq(auditLog.entityId, id),
        eq(auditLog.action, "maintenance.status"),
        sql`${auditLog.after}->>'status' = 'review'`,
      ),
    )
    .orderBy(desc(auditLog.createdAt))
    .limit(1);
  if (sent?.by !== actor.id) return;
  const [other] = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(inArray(user.staffRole, ["admin", "finance", "dispatcher"]), ne(user.id, actor.id)))
    .limit(1);
  if (other) throw new ConflictError("maintenance_self_review");
}

/**
 * The jobs in review that this person sent there themselves, and so can't
 * approve (someone else on the team can): the board shows them as waiting.
 */
export async function sentToReviewByMe(db: Db, actor: Actor, ids: string[]) {
  authorize(actor, "fleet:read");
  if (!ids.length) return new Set<string>();
  const [other] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(inArray(user.staffRole, ["admin", "finance", "dispatcher"]), ne(user.id, actor.id)))
    .limit(1);
  if (!other) return new Set<string>();
  const rows = await db
    .selectDistinctOn([auditLog.entityId], { id: auditLog.entityId, by: auditLog.actorUserId })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.entityType, "maintenance"),
        inArray(auditLog.entityId, ids),
        eq(auditLog.action, "maintenance.status"),
        sql`${auditLog.after}->>'status' = 'review'`,
      ),
    )
    .orderBy(auditLog.entityId, desc(auditLog.createdAt));
  return new Set(rows.filter((r) => r.by === actor.id).map((r) => r.id));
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
) {
  if (!NEXT_STATUS[event.status].includes(status)) throw new ConflictError("invalid_transition");
  const now = new Date();
  const started = status === "in_progress" || status === "review" || status === "done";
  // Skipping « In progress » (Planned → Review or Done): the work happened, so it
  // started by now at the latest, even if the planned window was later.
  const skipped = event.status === "planned" && (status === "review" || status === "done");
  const [row] = await tx
    .update(maintenanceEvents)
    .set({
      status,
      // Record when work actually started and ended, unless the planner already said.
      startsAt: started && (!event.startsAt || (skipped && event.startsAt > now)) ? now : event.startsAt,
      endsAt: status === "done" && (!event.endsAt || event.endsAt > now) ? now : event.endsAt,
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
