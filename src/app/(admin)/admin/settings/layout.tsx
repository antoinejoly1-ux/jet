import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { SettingsNav, type SettingsLink } from "./settings-nav";

/** Settings with their sections beside them (Mercury): the team, the audit log, developers, privacy, and one's own account. */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const viewer = await requireStaff();
  const t = await getTranslations("team");
  const tn = await getTranslations("userMenu");
  const admin: SettingsLink[] = [
    ...(can(viewer, "team:manage") ? [{ href: "/admin/settings", key: "team" as const, label: t("title") }] : []),
    ...(can(viewer, "audit:read")
      ? [{ href: "/admin/settings/audit", key: "audit" as const, label: t("auditTitle") }]
      : []),
    ...(can(viewer, "integrations:manage")
      ? [{ href: "/admin/settings/developers", key: "developers" as const, label: t("developersTitle") }]
      : []),
    ...(can(viewer, "team:manage")
      ? [{ href: "/admin/settings/privacy", key: "privacy" as const, label: t("privacyShort") }]
      : []),
  ];
  if (admin.length === 0) return children;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10">
      <aside className="lg:sticky lg:top-24 lg:self-start lg:pt-1">
        <SettingsNav
          label={t("sectionsNav")}
          groups={[
            { title: t("groupOrganization"), links: admin },
            { title: t("groupPersonal"), links: [{ href: "/account", key: "account", label: tn("account") }] },
          ]}
        />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
