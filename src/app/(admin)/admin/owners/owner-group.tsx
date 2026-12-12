import { MailPlus, Plane } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PersonAvatar } from "@/components/ui/person";
import type { GroupMember, OwnerGroup } from "@/lib/services/owners";

/**
 * Owners who belong together, as one card: the holding company and its
 * aircraft on top, how each aircraft is shared out, then every co-owner with
 * their share and the people who sign in for them.
 */
export async function OwnerGroupCard({ group, canInvite }: { group: OwnerGroup; canInvite: boolean }) {
  const t = await getTranslations("owners");
  const format = await getFormatter();
  const pct = (bp: number) => format.number(bp / 10000, { style: "percent", maximumFractionDigits: 2 });
  const titleId = `group-${group.company?.id ?? group.aircraft[0]?.id ?? "loose"}`;
  const several = group.aircraft.length > 1;
  const accounts = group.members.filter((m) => m.members > 0).length;

  return (
    <section
      aria-labelledby={titleId}
      className="bg-surface border-border shadow-card overflow-hidden rounded-xl border"
    >
      <header className="flex flex-col gap-4 px-4 pt-4 pb-4 sm:px-5">
        <div className="min-w-0">
          <h2 id={titleId} className="truncate text-[15px] leading-6 font-medium tracking-[-0.005em]">
            {group.company ? (
              <Link href={`/admin/holding-companies/${group.company.id}`} className="hover:underline">
                {group.company.legalName}
              </Link>
            ) : group.aircraft[0] ? (
              group.aircraft[0].registration
            ) : (
              t("groups.noShare")
            )}
          </h2>
          <p className="text-muted mt-0.5 text-[13px]">
            {t("groups.summary", { owners: group.members.length, accounts })}
          </p>
        </div>
        {group.aircraft.map((a) => {
          const parts = group.members.flatMap((m) =>
            m.shares.filter((s) => s.aircraftId === a.id).map((s) => ({ id: m.id, bp: s.percentageBp })),
          );
          return (
            <div key={a.id} className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <Link
                  href={`/admin/aircraft/${a.id}`}
                  className="group/plane flex min-w-0 items-center gap-2 rounded-sm"
                >
                  <Plane className="text-muted size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                  <span className="tabular shrink-0 font-medium whitespace-nowrap group-hover/plane:underline">
                    {a.registration}
                  </span>
                  <span className="text-muted truncate">{a.model}</span>
                </Link>
                <span className="text-muted tabular shrink-0">
                  {t("groups.allocated", { percent: pct(a.allocatedBp) })}
                </span>
              </div>
              {/* How the aircraft is shared out, one segment per co-owner; the pills below carry the numbers. */}
              <div aria-hidden className="bg-surface-muted flex h-1 gap-0.5 overflow-hidden rounded-full">
                {parts.map((p) => (
                  <span key={p.id} className="bg-accent h-full" style={{ width: `${p.bp / 100}%` }} />
                ))}
              </div>
            </div>
          );
        })}
      </header>
      <ul aria-label={t("groups.members")} className="divide-border border-border divide-y border-t">
        {group.members.map((m) => (
          <MemberRow key={m.id} member={m} several={several} canInvite={canInvite} pct={pct} />
        ))}
      </ul>
    </section>
  );
}

async function MemberRow({
  member: m,
  several,
  canInvite,
  pct,
}: {
  member: GroupMember;
  several: boolean;
  canInvite: boolean;
  pct: (bp: number) => string;
}) {
  const t = await getTranslations("owners");
  // The people who sign in for this owner, unless the only one is the owner themself.
  const people = m.logins.some((l) => l.name !== m.legalName) ? m.logins : [];
  const access =
    m.members > 0 ? (
      <Badge tone="success">{t("accounts", { count: m.members })}</Badge>
    ) : m.invited ? (
      <Badge tone="accent">{t("invitationPending")}</Badge>
    ) : canInvite ? (
      <Button asChild size="sm" variant="secondary">
        <Link href={`/admin/invitations?owner=${m.id}`}>
          <MailPlus aria-hidden />
          {t("invite")}
        </Link>
      </Button>
    ) : (
      <Badge>{t("notInvited")}</Badge>
    );

  return (
    <li className="hover:bg-surface-sunken relative flex items-center gap-3 px-4 py-3 transition-colors sm:px-5">
      <Avatar name={m.legalName} image={m.image} className="size-9 text-xs" />
      <div className="min-w-0 flex-1">
        {/* The whole row opens the owner; the invite button sits above the link. */}
        <Link
          href={`/admin/owners/${m.id}`}
          className="block truncate text-sm font-medium after:absolute after:inset-0"
        >
          {m.legalName}
        </Link>
        {people.length ? (
          <p className="text-muted mt-0.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            {people.map((p) => (
              <span key={p.userId} className="inline-flex min-w-0 items-center gap-1.5">
                <PersonAvatar name={p.name} image={p.image} />
                <span className="truncate">
                  {p.name}
                  {p.role !== "owner" ? <span className="text-faint"> · {t(`memberRoles.${p.role}`)}</span> : null}
                </span>
              </span>
            ))}
          </p>
        ) : (
          <p className="text-muted truncate text-[13px]">{m.email ?? t(`types.${m.type}`)}</p>
        )}
      </div>
      {/* On a phone the share and the access stack on the right; from 768 px they line up in columns. */}
      <div className="flex shrink-0 flex-col items-end gap-1.5 self-start md:flex-row md:items-center md:gap-0 md:self-auto">
        {m.shares.length ? (
          <span className="flex flex-wrap justify-end gap-1">
            {m.shares.map((s) => (
              <span
                key={s.aircraftId}
                className="bg-surface-muted tabular inline-flex h-7 items-center rounded-full px-3 text-[13px] font-medium"
              >
                {several ? <span className="text-muted mr-1.5">{s.registration}</span> : null}
                {pct(s.percentageBp)}
              </span>
            ))}
          </span>
        ) : null}
        <div className="relative z-10 flex items-center md:w-40 md:justify-end">{access}</div>
      </div>
    </li>
  );
}
