import { ScrollText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Avatar } from "@/components/ui/avatar";
import { FilterPills } from "@/components/ui/filter-pills";
import { Table, TableCard, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { auditActionKey } from "@/lib/audit-labels";
import { listAudit } from "@/lib/services/team";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("team"))("auditTitle") };
}

const FILTERS = [
  "",
  "auth.",
  "owner.",
  "aircraft.",
  "flight",
  "maintenance.",
  "share.",
  "invoice.",
  "transaction.",
  "budget.",
  "invitation.",
  "team.",
] as const;

export default async function AuditPage({ searchParams }: PageProps<"/admin/settings/audit">) {
  const viewer = await requireStaff();
  if (!can(viewer, "audit:read")) redirect("/admin/settings");
  const { action, before } = await searchParams;
  const filter = typeof action === "string" && (FILTERS as readonly string[]).includes(action) ? action : "";
  const t = await getTranslations("audit");
  const tt = await getTranslations("team");
  const format = await getFormatter();
  const { rows, hasMore } = await listAudit(db, viewer, {
    action: filter,
    before: typeof before === "string" ? before : undefined,
  });
  const href = (params: Record<string, string>) => `/admin/settings/audit?${new URLSearchParams(params).toString()}`;

  return (
    <>
      <PageHeader title={tt("auditTitle")} description={tt("auditBody")} />
      <FilterPills
        label={t("filters")}
        className="mb-5"
        items={FILTERS.map((f) => ({
          href: href(f ? { action: f } : {}),
          label: t(`filter.${f ? f.replace(/\.$/, "") : "all"}`),
          active: filter === f,
        }))}
      />
      {rows.length === 0 ? (
        <EmptyState icon={ScrollText} title={t("emptyTitle")} body={t("empty")} />
      ) : (
        <TableCard>
          <Table className="table-fixed">
            <THead>
              <tr>
                <TH className="hidden w-44 sm:table-cell">{t("when")}</TH>
                <TH>{t("what")}</TH>
                <TH className="hidden w-36 md:table-cell">{t("ip")}</TH>
              </tr>
            </THead>
            <tbody>
              {rows.map((r) => {
                const key = auditActionKey(r.action);
                const entity = r.entityType ? `entities.${r.entityType}` : null;
                return (
                  <TR key={r.id}>
                    <TD className="text-muted tabular hidden py-3 text-[13px] sm:table-cell">
                      {format.dateTime(r.createdAt, { dateStyle: "medium", timeStyle: "short" })}
                    </TD>
                    <TD className="py-3">
                      <span className="flex items-start gap-2.5">
                        <Avatar
                          name={r.actorName ?? t("system")}
                          className="hidden size-6 text-[10px] tracking-normal sm:flex"
                        />
                        <span className="min-w-0">
                          <span className="font-medium">{r.actorName ?? t("system")}</span>{" "}
                          {t.has(key) ? t(key) : r.action}
                          {entity ? (
                            <span className="text-muted"> · {t.has(entity) ? t(entity) : r.entityType}</span>
                          ) : null}
                          <span className="text-muted tabular block text-xs sm:hidden">
                            {format.dateTime(r.createdAt, { dateStyle: "medium", timeStyle: "short" })}
                          </span>
                        </span>
                      </span>
                    </TD>
                    <TD className="text-faint tabular hidden truncate text-[13px] md:table-cell">
                      {r.ipAddress ?? "—"}
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        </TableCard>
      )}
      {hasMore ? (
        <div className="mt-4 flex justify-center">
          <Button asChild variant="outline" size="sm">
            <Link
              href={
                href({ ...(filter ? { action: filter } : {}), before: rows.at(-1)!.createdAt.toISOString() }) as never
              }
            >
              {t("older")}
            </Link>
          </Button>
        </div>
      ) : null}
    </>
  );
}
