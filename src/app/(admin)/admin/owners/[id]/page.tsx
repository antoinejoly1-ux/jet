import { zonedDay } from "@/lib/time";
import { Eye, MailPlus, MessageSquare, Pencil, Plane, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { startViewAsAction } from "@/app/actions/view-as";
import { ArchiveForm } from "@/components/admin/archive-form";
import { History } from "@/components/admin/history";
import { DetailHeader, DetailList } from "@/components/admin/page-parts";
import { MemberAccessForm } from "@/components/admin/member-access-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardHeader } from "@/components/ui/card";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours } from "@/lib/format";
import { NotFoundError } from "@/lib/services/errors";
import { getOwner } from "@/lib/services/owners";
import { cn } from "@/lib/utils";
import { openOwnerConversationAction } from "../../messages/actions";
import { archiveOwnerAction, removeMemberAction, updateMemberAction } from "../actions";

export async function generateMetadata({ params }: PageProps<"/admin/owners/[id]">): Promise<Metadata> {
  const { id } = await params;
  const viewer = await requireStaff();
  const detail = await getOwner(db, viewer, id).catch(() => null);
  return { title: detail?.owner.legalName ?? "" };
}

export default async function OwnerDetailPage({ params }: PageProps<"/admin/owners/[id]">) {
  const viewer = await requireStaff();
  const { id } = await params;
  const t = await getTranslations("owners");
  const format = await getFormatter();
  const { owner, shares, members, pendingInvitations, history } = await getOwner(db, viewer, id).catch((e) =>
    e instanceof NotFoundError ? notFound() : Promise.reject(e),
  );
  const canWrite = can(viewer, "owners:write");
  const today = zonedDay(new Date());
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });

  const activeShares = shares.filter((s) => !s.endsOn || s.endsOn > today);
  const access =
    members.length > 0
      ? { tone: "success" as const, label: t("accounts", { count: members.length }) }
      : pendingInvitations.length > 0
        ? { tone: "accent" as const, label: t("invitationPending") }
        : { tone: "neutral" as const, label: t("notInvited") };

  return (
    <>
      <DetailHeader
        back={{ href: "/admin/owners", label: t("back") }}
        media={<Avatar name={owner.legalName} image={null} className="size-14 text-base sm:size-16" />}
        title={owner.legalName}
        badges={
          <>
            <Badge>{t(`types.${owner.type}`)}</Badge>
            <Badge tone={access.tone}>{access.label}</Badge>
          </>
        }
        meta={[owner.email, activeShares.map((s) => s.registration).join(", ")].filter(Boolean).join(" · ")}
        actions={
          <>
            {can(viewer, "messages:reply") ? (
              <form action={openOwnerConversationAction.bind(null, owner.id)}>
                <Button type="submit" variant="secondary">
                  <MessageSquare aria-hidden />
                  {t("write")}
                </Button>
              </form>
            ) : null}
            <form action={startViewAsAction.bind(null, owner.id)}>
              <Button type="submit" variant="secondary">
                <Eye aria-hidden />
                {t("viewAs")}
              </Button>
            </form>
            {can(viewer, "owners:invite") ? (
              <Button asChild variant="secondary">
                <Link href={`/admin/invitations?owner=${owner.id}`}>
                  <MailPlus aria-hidden />
                  {t("invite")}
                </Link>
              </Button>
            ) : null}
            {canWrite ? (
              <Button asChild>
                <Link href={`/admin/owners/${owner.id}/edit`}>
                  <Pencil aria-hidden />
                  {t("edit")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card aria-labelledby="shares-title">
            <CardHeader
              id="shares-title"
              title={t("shares")}
              description={can(viewer, "fleet:write") ? t("sharesHint") : undefined}
            />
            {shares.length === 0 ? (
              <p className="text-muted text-sm">{t("noShares")}</p>
            ) : (
              <ul className="divide-border border-border divide-y border-t">
                {shares.map((s) => {
                  const active = !s.endsOn || s.endsOn > today;
                  return (
                    <li key={s.id} className="flex items-center gap-3 py-3 last:pb-0">
                      <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                        <Plane className="size-4" strokeWidth={1.75} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-2">
                          <Link
                            href={`/admin/aircraft/${s.aircraftId}`}
                            className={cn("font-medium hover:underline", !active && "text-muted")}
                          >
                            {s.registration}
                          </Link>
                          <span className="text-muted text-[13px]">{s.model}</span>
                          {!active ? <Badge>{t("endedBadge")}</Badge> : null}
                        </p>
                        <p className="text-muted truncate text-[13px]">
                          {[
                            s.annualHoursMinutes
                              ? t("perYear", { hours: formatHours(s.annualHoursMinutes, viewer.locale) })
                              : null,
                            active ? t("since", { date: day(s.startsOn) }) : t("ended", { date: day(s.endsOn!) }),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "tabular shrink-0 text-xl font-normal tracking-[-0.01em]",
                          !active && "text-muted",
                        )}
                      >
                        {format.number(s.percentageBp / 10000, { style: "percent", maximumFractionDigits: 2 })}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card aria-labelledby="logins-title">
            <CardHeader id="logins-title" title={t("loginsTitle")} />
            {members.length === 0 && pendingInvitations.length === 0 ? (
              // Only those who can invite are told to send an invitation.
              <p className="text-muted text-sm">{can(viewer, "owners:invite") ? t("noLogins") : t("noLoginsYet")}</p>
            ) : (
              <ul className="divide-border border-border divide-y border-t">
                {members.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-2 gap-y-3 py-3 last:pb-0 md:flex-nowrap">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={m.name} image={null} className="size-9 text-xs" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{m.name}</p>
                        <p className="text-muted truncate text-[13px]">{m.email}</p>
                      </div>
                    </div>
                    <div className="order-3 basis-full pl-12 md:order-2 md:basis-auto md:pl-0">
                      {canWrite ? (
                        <MemberAccessForm
                          name={m.name}
                          role={m.role}
                          canSeeFinances={m.canSeeFinances}
                          action={updateMemberAction.bind(null, owner.id, m.id)}
                        />
                      ) : (
                        <Badge>
                          {t(`memberRoles.${m.role}`)}
                          {m.role !== "owner" && m.canSeeFinances ? ` · ${t("seesFinances")}` : ""}
                        </Badge>
                      )}
                    </div>
                    {canWrite ? (
                      <form action={removeMemberAction.bind(null, owner.id, m.id)} className="order-2 md:order-3">
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          className="text-muted hover:text-danger size-8"
                          aria-label={t("removeLogin", { name: m.name })}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
                {pendingInvitations.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-3 last:pb-0">
                    <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                      <MailPlus className="size-4" strokeWidth={1.75} aria-hidden />
                    </span>
                    <p className="min-w-0 flex-1 truncate text-sm">{i.email}</p>
                    <Badge tone="accent">{t("invitationPending")}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card aria-labelledby="contact-title">
            <CardHeader id="contact-title" title={t("contact")} />
            <DetailList
              items={[
                { label: t("email"), value: <span className="break-all">{owner.email ?? "—"}</span> },
                { label: t("phone"), value: owner.phone ?? "—" },
                { label: t("language"), value: owner.locale === "fr" ? "Français" : "English" },
              ]}
            />
            {owner.notes ? (
              <div className="border-border mt-4 border-t pt-4">
                <p className="text-muted mb-1 text-[13px]">{t("notes")}</p>
                <p className="text-sm whitespace-pre-line">{owner.notes}</p>
              </div>
            ) : null}
          </Card>

          <Card aria-labelledby="history-title">
            <CardHeader id="history-title" title={t("history")} />
            <History entries={history} />
          </Card>

          {canWrite ? (
            <Card aria-labelledby="archive-title">
              <CardHeader id="archive-title" title={t("archiveTitle")} description={t("archiveBody")} />
              <ArchiveForm
                action={archiveOwnerAction.bind(null, owner.id)}
                label={t("archive")}
                question={t("archiveConfirm")}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
