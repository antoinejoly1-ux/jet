import { Mail, MailPlus } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DataList, DataRow } from "@/components/admin/page-parts";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import Link from "next/link";
import { InviteAllButton } from "@/components/admin/invite-all-button";
import { listInvitations, listOwnersWithoutAccess } from "@/lib/services/invitations";
import { listOwners } from "@/lib/services/owners";
import { inviteAllAction, revokeInvitationAction } from "./actions";
import { InviteForm } from "./invite-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("invitations") };
}

const TONE = {
  valid: "accent",
  accepted: "success",
  expired: "neutral",
  revoked: "neutral",
  not_found: "neutral",
} as const;

export default async function InvitationsPage({ searchParams }: PageProps<"/admin/invitations">) {
  const viewer = await requireStaff();
  const t = await getTranslations("invitations");
  const format = await getFormatter();

  if (!can(viewer, "owners:invite")) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={MailPlus} title={t("noPermissionTitle")} body={t("noPermissionBody")} />
      </>
    );
  }

  const { owner: preselected } = await searchParams;
  const [owners, rows, withoutAccess] = await Promise.all([
    listOwners(db, viewer),
    listInvitations(db, viewer),
    listOwnersWithoutAccess(db, viewer),
  ]);
  const withEmail = withoutAccess.filter((o) => o.email);

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      {withoutAccess.length ? (
        <Card aria-labelledby="without-access-title" className="mb-5">
          <CardHeader
            id="without-access-title"
            title={t("withoutAccessTitle", { count: withoutAccess.length })}
            description={t("withoutAccessBody")}
          />
          <ul className="mb-4 flex flex-wrap gap-2">
            {withoutAccess.map((o) => (
              <li key={o.id}>
                <Link
                  href={o.email ? `/admin/owners/${o.id}` : `/admin/owners/${o.id}/edit`}
                  className="bg-surface-muted hover:bg-border inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors"
                >
                  {o.legalName}
                  {!o.email ? <span className="text-warning text-xs font-medium">{t("noEmail")}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
          <InviteAllButton action={inviteAllAction} count={withEmail.length} />
        </Card>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-5">
        <Card aria-labelledby="new-invitation-title">
          <CardHeader id="new-invitation-title" title={t("newInvitation")} />
          <InviteForm
            defaultTarget={typeof preselected === "string" ? `owner:${preselected}` : undefined}
            owners={owners.map(({ id, legalName }) => ({ id, legalName }))}
            canInviteStaff={can(viewer, "team:manage")}
          />
        </Card>
        {rows.length === 0 ? (
          <EmptyState icon={MailPlus} title={t("emptyTitle")} body={t("emptyBody")} />
        ) : (
          <DataList
            label={t("sentTitle")}
            columns="minmax(0,1fr) 7rem 6.5rem"
            head={[{ label: t("sentTitle") }, { label: t("stateColumn") }, { label: "" }]}
          >
            {rows.map((r) => (
              <DataRow key={r.id} className="hover:bg-transparent">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                    <Mail className="size-4" strokeWidth={1.75} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.email}</p>
                    <p className="text-muted truncate text-[13px]">
                      {r.ownerName ?? t(`staffRoles.${r.staffRole ?? "admin"}`)} ·{" "}
                      {format.dateTime(r.createdAt, { dateStyle: "medium" })}
                    </p>
                  </div>
                </div>
                <div>
                  <Badge tone={TONE[r.state]}>{t(`states.${r.state}`)}</Badge>
                </div>
                <div className="md:text-right">
                  {r.state === "valid" ? (
                    <form action={revokeInvitationAction.bind(null, r.id)}>
                      <Button type="submit" size="sm" variant="ghost">
                        {t("revoke")}
                      </Button>
                    </form>
                  ) : null}
                </div>
              </DataRow>
            ))}
          </DataList>
        )}
      </div>
    </>
  );
}
