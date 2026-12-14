import { Settings, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { TeamInviteDialog } from "@/components/admin/team-invite-dialog";
import { StaffRoleForm } from "@/components/admin/staff-role-form";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listStaff } from "@/lib/services/team";
import { IntegrationsCard } from "./integrations-card";
import { setStaffRoleAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("settings") };
}

export default async function SettingsPage() {
  const viewer = await requireStaff();
  const t = await getTranslations("team");
  const format = await getFormatter();

  if (!can(viewer, "team:manage")) {
    return (
      <>
        <PageHeader title={t("settingsTitle")} />
        <EmptyState icon={Settings} title={t("adminOnlyTitle")} body={t("adminOnlyBody")} />
      </>
    );
  }

  const staff = await listStaff(db, viewer);
  const secured = staff.filter((s) => s.twoFactorEnabled).length;

  return (
    <>
      <PageHeader title={t("settingsTitle")} description={t("settingsSubtitle")} />
      <div className="flex flex-col gap-6">
        <section
          aria-labelledby="team-title"
          className="bg-surface border-border shadow-card overflow-hidden rounded-xl border"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
            <div className="min-w-0">
              <h2 id="team-title" className="text-[15px] leading-6 font-medium">
                {t("title")}
              </h2>
              <p className="text-muted mt-0.5 text-[13px]">
                {t("members", { count: staff.length })} · {t("securedCount", { count: secured, total: staff.length })}
              </p>
            </div>
            <TeamInviteDialog />
          </div>
          <ul className="border-border divide-border divide-y border-t">
            {staff.map((s) => (
              <li key={s.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <Avatar name={s.name} image={s.image} className="size-10 text-xs" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <span className="truncate">{s.name}</span>
                      {s.id === viewer.id ? <Badge tone="accent">{t("you")}</Badge> : null}
                    </p>
                    <p className="text-muted truncate text-[13px]">{s.email}</p>
                    <p className="text-muted mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      {s.twoFactorEnabled ? (
                        <span className="text-success inline-flex items-center gap-1">
                          <ShieldCheck className="size-3.5" strokeWidth={1.75} aria-hidden />
                          {t("twoFactorOn")}
                        </span>
                      ) : (
                        <span className="text-warning inline-flex items-center gap-1">
                          <ShieldAlert className="size-3.5" strokeWidth={1.75} aria-hidden />
                          {t("twoFactorOff")}
                        </span>
                      )}
                      <span>
                        {s.lastSignInAt
                          ? t("lastSignIn", { date: format.relativeTime(s.lastSignInAt) })
                          : t("neverSignedIn")}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="pl-[54px] sm:shrink-0 sm:pl-0 [&_select]:w-44 [&>form]:items-start sm:[&>form]:items-end">
                  <StaffRoleForm action={setStaffRoleAction.bind(null, s.id)} current={s.staffRole!} name={s.name} />
                </div>
              </li>
            ))}
          </ul>
        </section>
        <IntegrationsCard viewer={viewer} />
      </div>
    </>
  );
}
