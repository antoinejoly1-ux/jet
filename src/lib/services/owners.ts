import "server-only";
import { and, asc, desc, eq, gt, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { aircraft, auditLog, holdingCompanies, invitations, ownerMembers, owners, shares, user } from "@/lib/db/schema";
import { authorize, type Actor } from "@/lib/auth/policy";
import { ownerInput, type OwnerInput } from "@/lib/validation/admin";
import { recordAudit } from "./audit";
import { NotFoundError, ConflictError } from "./errors";

export type OwnerAccess = "active" | "invited" | "not_invited";

const hasMembers = sql`exists (select 1 from owner_members m where m.owner_id = ${owners.id})`;
const hasPendingInvitation = sql`exists (select 1 from invitations i where i.owner_id = ${owners.id}
  and i.accepted_at is null and i.revoked_at is null and i.expires_at > now())`;

/**
 * Every active owner with the aircraft they hold shares in. Staff only.
 * `access` narrows to owners with a login ("active"), with an invitation on
 * its way ("invited"), or with neither ("not_invited").
 */
export async function listOwners(db: Db, actor: Actor, opts: { q?: string; access?: OwnerAccess } = {}) {
  authorize(actor, "owners:read");
  const q = opts.q?.trim();
  const access =
    opts.access === "active"
      ? hasMembers
      : opts.access === "invited"
        ? and(sql`not ${hasMembers}`, hasPendingInvitation)
        : opts.access === "not_invited"
          ? and(sql`not ${hasMembers}`, sql`not ${hasPendingInvitation}`)
          : undefined;
  return db
    .select({
      id: owners.id,
      legalName: owners.legalName,
      type: owners.type,
      email: owners.email,
      aircraft: sql<string[]>`coalesce(array_agg(${aircraft.registration} order by ${aircraft.registration})
        filter (where ${aircraft.id} is not null and (${shares.endsOn} is null or ${shares.endsOn} > current_date)), '{}')`,
      members: sql<number>`(select count(*)::int from owner_members m where m.owner_id = ${owners.id})`,
      invited: sql<boolean>`${hasPendingInvitation}`,
      image: sql<string | null>`(select u.image from owner_members m join users u on u.id = m.user_id
        where m.owner_id = ${owners.id} and u.image is not null order by (m.role = 'owner') desc limit 1)`,
    })
    .from(owners)
    .leftJoin(shares, eq(shares.ownerId, owners.id))
    .leftJoin(aircraft, eq(aircraft.id, shares.aircraftId))
    .where(
      and(
        isNull(owners.deletedAt),
        access,
        q
          ? or(ilike(owners.legalName, `%${q}%`), ilike(owners.email, `%${q}%`), ilike(aircraft.registration, `%${q}%`))
          : undefined,
      ),
    )
    .groupBy(owners.id)
    .orderBy(asc(owners.legalName));
}

export type OwnerListRow = Awaited<ReturnType<typeof listOwners>>[number];

/** One owner inside a group: their share of each of the group's aircraft, and who signs in for them. */
export type GroupMember = OwnerListRow & {
  shares: { aircraftId: string; registration: string; percentageBp: number }[];
  logins: { userId: string; name: string; image: string | null; role: "owner" | "assistant" | "read_only" }[];
};

export type OwnerGroup = {
  /** The holding company, or null for owners who hold no share today. */
  company: { id: string; legalName: string } | null;
  aircraft: { id: string; registration: string; model: string; allocatedBp: number }[];
  members: GroupMember[];
};

/**
 * The same owners as `listOwners`, grouped the way they belong together: by the
 * holding company that owns their aircraft (its shareholders are the
 * co-owners), each with their shares and the people who sign in for them.
 * Owners without a current share come last, in a group of their own.
 */
export async function listOwnerGroups(
  db: Db,
  actor: Actor,
  opts: { q?: string; access?: OwnerAccess } = {},
): Promise<OwnerGroup[]> {
  const rows = await listOwners(db, actor, opts);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const today = new Date().toISOString().slice(0, 10);
  const current = or(isNull(shares.endsOn), gt(shares.endsOn, today));
  const [shareRows, loginRows] = await Promise.all([
    db
      .select({
        ownerId: shares.ownerId,
        percentageBp: shares.percentageBp,
        aircraftId: aircraft.id,
        registration: aircraft.registration,
        model: aircraft.model,
        companyId: holdingCompanies.id,
        companyName: holdingCompanies.legalName,
        // Everything allocated on the aircraft, filtered rows or not: « 100 % » means fully shared out.
        allocatedBp: sql<number>`(select coalesce(sum(s2.percentage_bp), 0)::int from shares s2
          where s2.aircraft_id = ${aircraft.id}
          and (s2.ends_on is null or s2.ends_on > ${today}))`,
      })
      .from(shares)
      .innerJoin(aircraft, and(eq(aircraft.id, shares.aircraftId), isNull(aircraft.deletedAt)))
      .leftJoin(holdingCompanies, eq(holdingCompanies.id, aircraft.holdingCompanyId))
      .where(and(inArray(shares.ownerId, ids), current))
      .orderBy(asc(aircraft.registration)),
    db
      .select({
        ownerId: ownerMembers.ownerId,
        userId: user.id,
        name: user.name,
        image: user.image,
        role: ownerMembers.role,
      })
      .from(ownerMembers)
      .innerJoin(user, eq(user.id, ownerMembers.userId))
      .where(inArray(ownerMembers.ownerId, ids))
      .orderBy(sql`(${ownerMembers.role} = 'owner') desc`, asc(user.name)),
  ]);

  const logins = new Map<string, GroupMember["logins"]>();
  for (const l of loginRows)
    logins.set(l.ownerId, [
      ...(logins.get(l.ownerId) ?? []),
      { userId: l.userId, name: l.name, image: l.image, role: l.role },
    ]);

  // An aircraft without a holding company is a group of its own, named after the aircraft.
  const groups = new Map<string, OwnerGroup>();
  const byOwner = new Map(rows.map((r) => [r.id, r]));
  for (const sh of shareRows) {
    const key = sh.companyId ?? `aircraft:${sh.aircraftId}`;
    const group = groups.get(key) ?? {
      company: sh.companyId ? { id: sh.companyId, legalName: sh.companyName! } : null,
      aircraft: [],
      members: [],
    };
    groups.set(key, group);
    if (!group.aircraft.some((a) => a.id === sh.aircraftId))
      group.aircraft.push({
        id: sh.aircraftId,
        registration: sh.registration,
        model: sh.model,
        allocatedBp: sh.allocatedBp,
      });
    let member = group.members.find((m) => m.id === sh.ownerId);
    if (!member) {
      member = { ...byOwner.get(sh.ownerId)!, shares: [], logins: logins.get(sh.ownerId) ?? [] };
      group.members.push(member);
    }
    member.shares.push({ aircraftId: sh.aircraftId, registration: sh.registration, percentageBp: sh.percentageBp });
  }
  const total = (m: GroupMember) => m.shares.reduce((n, s) => n + s.percentageBp, 0);
  const sorted = [...groups.values()]
    .map((g) => ({
      ...g,
      members: g.members.sort((a, b) => total(b) - total(a) || a.legalName.localeCompare(b.legalName)),
    }))
    .sort((a, b) =>
      (a.company?.legalName ?? a.aircraft[0]!.registration).localeCompare(
        b.company?.legalName ?? b.aircraft[0]!.registration,
      ),
    );
  const placed = new Set(shareRows.map((sh) => sh.ownerId));
  const loose = rows.filter((r) => !placed.has(r.id));
  if (loose.length)
    sorted.push({
      company: null,
      aircraft: [],
      members: loose.map((r) => ({ ...r, shares: [], logins: logins.get(r.id) ?? [] })),
    });
  return sorted;
}

/** One owner with everything the detail page shows. */
export async function getOwner(db: Db, actor: Actor, id: string) {
  authorize(actor, "owners:read");
  const [owner] = await db
    .select()
    .from(owners)
    .where(and(eq(owners.id, id), isNull(owners.deletedAt)));
  if (!owner) throw new NotFoundError("owner");

  const [ownerShares, members, pendingInvitations, history] = await Promise.all([
    db
      .select({
        id: shares.id,
        aircraftId: aircraft.id,
        registration: aircraft.registration,
        model: aircraft.model,
        percentageBp: shares.percentageBp,
        annualHoursMinutes: shares.annualHoursMinutes,
        startsOn: shares.startsOn,
        endsOn: shares.endsOn,
      })
      .from(shares)
      .innerJoin(aircraft, eq(aircraft.id, shares.aircraftId))
      .where(eq(shares.ownerId, id))
      .orderBy(asc(shares.endsOn), asc(aircraft.registration)),
    db
      .select({
        id: ownerMembers.id,
        userId: user.id,
        name: user.name,
        email: user.email,
        role: ownerMembers.role,
        canSeeFinances: ownerMembers.canSeeFinances,
        since: ownerMembers.createdAt,
      })
      .from(ownerMembers)
      .innerJoin(user, eq(user.id, ownerMembers.userId))
      .where(eq(ownerMembers.ownerId, id))
      .orderBy(asc(user.name)),
    db
      .select({
        id: invitations.id,
        email: invitations.email,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
      })
      .from(invitations)
      .where(and(eq(invitations.ownerId, id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
      .orderBy(desc(invitations.createdAt)),
    db
      .select({ id: auditLog.id, action: auditLog.action, actorName: user.name, createdAt: auditLog.createdAt })
      .from(auditLog)
      .leftJoin(user, eq(user.id, auditLog.actorUserId))
      .where(and(eq(auditLog.entityType, "owner"), eq(auditLog.entityId, id)))
      .orderBy(desc(auditLog.createdAt))
      .limit(20),
  ]);

  return { owner, shares: ownerShares, members, pendingInvitations, history };
}

export async function createOwner(db: Db, actor: Actor, raw: OwnerInput) {
  authorize(actor, "owners:write");
  const input = ownerInput.parse(raw);
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(owners).values(input).returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "owner.create",
      entityType: "owner",
      entityId: row.id,
      after: input,
    });
    return row;
  });
}

export async function updateOwner(db: Db, actor: Actor, id: string, raw: OwnerInput) {
  authorize(actor, "owners:write");
  const input = ownerInput.parse(raw);
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(owners)
      .where(and(eq(owners.id, id), isNull(owners.deletedAt)))
      .for("update");
    if (!before) throw new NotFoundError("owner");
    const [row] = await tx.update(owners).set(input).where(eq(owners.id, id)).returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "owner.update",
      entityType: "owner",
      entityId: id,
      before: pick(before, Object.keys(input)),
      after: input,
    });
    return row;
  });
}

/** Archives an owner. Refused while they still hold an active share. */
export async function archiveOwner(db: Db, actor: Actor, id: string) {
  authorize(actor, "owners:write");
  await db.transaction(async (tx) => {
    const active = await tx
      .select({ id: shares.id })
      .from(shares)
      .where(and(eq(shares.ownerId, id), isNull(shares.endsOn)))
      .limit(1);
    if (active.length > 0) throw new ConflictError("owner_has_active_shares");
    const [row] = await tx
      .update(owners)
      .set({ deletedAt: new Date() })
      .where(and(eq(owners.id, id), isNull(owners.deletedAt)))
      .returning({ id: owners.id });
    if (!row) throw new NotFoundError("owner");
    await tx.delete(ownerMembers).where(eq(ownerMembers.ownerId, id));
    await recordAudit(tx, { actorUserId: actor.id, action: "owner.archive", entityType: "owner", entityId: id });
  });
}

export const memberAccessInput = z.object({
  role: z.enum(["owner", "assistant", "read_only"]),
  canSeeFinances: z.boolean(),
});
export type MemberAccessInput = z.input<typeof memberAccessInput>;

/** Changes what one login may do for an owner. Owners always see finances, so the flag only applies to others. */
export async function updateOwnerMember(
  db: Db,
  actor: Actor,
  ownerId: string,
  memberId: string,
  raw: MemberAccessInput,
) {
  authorize(actor, "owners:write");
  const input = memberAccessInput.parse(raw);
  const next = { role: input.role, canSeeFinances: input.role !== "owner" && input.canSeeFinances };
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select({ role: ownerMembers.role, canSeeFinances: ownerMembers.canSeeFinances, userId: ownerMembers.userId })
      .from(ownerMembers)
      .where(and(eq(ownerMembers.id, memberId), eq(ownerMembers.ownerId, ownerId)))
      .for("update");
    if (!before) throw new NotFoundError("member");
    await tx.update(ownerMembers).set(next).where(eq(ownerMembers.id, memberId));
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "owner.member_update",
      entityType: "owner",
      entityId: ownerId,
      before,
      after: { userId: before.userId, ...next },
    });
  });
}

/** Removes one login's access to an owner (the account itself is kept). */
export async function removeOwnerMember(db: Db, actor: Actor, ownerId: string, memberId: string) {
  authorize(actor, "owners:write");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .delete(ownerMembers)
      .where(and(eq(ownerMembers.id, memberId), eq(ownerMembers.ownerId, ownerId)))
      .returning();
    if (!row) throw new NotFoundError("member");
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "owner.member_remove",
      entityType: "owner",
      entityId: ownerId,
      before: { userId: row.userId, role: row.role },
    });
  });
}

function pick<T extends object>(obj: T, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, (obj as Record<string, unknown>)[k]]));
}
