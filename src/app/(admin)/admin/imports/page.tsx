import { Download, FileSpreadsheet, Upload } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { ImportWizard } from "@/components/admin/import-wizard";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listImports } from "@/lib/services/imports";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("imports") };
}

export default async function ImportsPage() {
  const viewer = await requireStaff();
  const t = await getTranslations("imports");
  if (!can(viewer, "finance:write")) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={Upload} title={t("noAccessTitle")} body={t("noAccessBody")} />
      </>
    );
  }
  const format = await getFormatter();
  const { rows, lastMapping } = await listImports(db, viewer);

  const fields = ["date", "registration", "owner", "kind", "amount", "category", "description"] as const;

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <ImportWizard lastMapping={lastMapping as Record<string, string> | null} locale={viewer.locale} />
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title={t("columnsTitle")} description={t("columnsBody")} />
            <ul className="flex flex-wrap gap-1.5">
              {fields.map((f) => (
                <li key={f}>
                  <Badge>{t(`fields.${f}`)}</Badge>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="p-0 sm:p-0">
            <CardHeader title={t("history")} className="mb-1 px-5 pt-5 sm:px-6 sm:pt-6" />
            {rows.length === 0 ? (
              <div className="flex items-center gap-3 px-5 pt-2 pb-6 sm:px-6">
                <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                  <FileSpreadsheet className="size-4" strokeWidth={1.75} aria-hidden />
                </span>
                <p className="text-muted text-sm">{t("noHistory")}</p>
              </div>
            ) : (
              <ul className="divide-border divide-y pb-2">
                {rows.map((r) => (
                  <li key={r.id}>
                    <a
                      href={`/files/${r.fileId}`}
                      className="hover:bg-surface-sunken flex items-center gap-3 px-5 py-3 transition-colors sm:px-6"
                    >
                      <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                        <FileSpreadsheet className="size-4" strokeWidth={1.75} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="tabular block text-sm font-medium">
                          {format.dateTime(r.createdAt, { dateStyle: "medium", timeStyle: "short" })}
                        </span>
                        <span className="text-muted block text-[13px]">
                          {t("historyLine", { imported: r.rowsImported, rejected: r.rowsRejected })}
                        </span>
                      </span>
                      <Download className="text-faint size-4 shrink-0" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
