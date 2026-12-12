import { Download, Eye, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DownloadLink } from "@/components/ui/download-link";
import { EmptyState } from "@/components/ui/empty-state";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StatSummary } from "@/components/billing/stat-summary";
import { lacksFinanceAccess, NoFinanceAccess } from "@/components/billing/no-finance-access";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { listOwnerInvoices } from "@/lib/services/invoices";
import { zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("invoices") };
}

const TONE = { issued: "accent", partial: "warning", overdue: "danger", paid: "success", void: "neutral" } as const;

/** The columns, shared by the header row and every invoice row (desktop). */
const COLUMNS =
  "md:grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_88px] md:items-center md:gap-4";

export default async function OwnerInvoicesPage() {
  const viewer = await requireAccess();
  if (lacksFinanceAccess(viewer))
    return (
      <NoFinanceAccess title={(await getTranslations("nav.items"))("invoices")} staff={Boolean(viewer.staffRole)} />
    );
  const t = await getTranslations("ownerInvoices");
  const locale = await getLocale();
  const format = await getFormatter();
  const rows = await listOwnerInvoices(db, viewer);
  const today = zonedDay(new Date());
  /** What the owner needs to know: to pay, late, paid in part, paid or voided. */
  const shown = (r: (typeof rows)[number]) =>
    r.status === "issued" && r.dueOn && r.dueOn < today
      ? "overdue"
      : r.status === "issued" && r.paidCents > 0
        ? "partial"
        : r.status;
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });
  // What's left to pay on open invoices (a part payment lowers it), and every payment received.
  const cadRows = rows.filter((r) => r.currency === "CAD");
  const open = (late: boolean) => {
    const group = cadRows.filter((r) => r.status === "issued" && (shown(r) === "overdue") === late);
    return { cents: group.reduce((a, r) => a + r.totalCents - r.paidCents, 0), count: group.length };
  };
  const due = open(false);
  const overdue = open(true);
  const paid = {
    cents: cadRows.filter((r) => r.status !== "void").reduce((a, r) => a + r.paidCents, 0),
    count: cadRows.filter((r) => r.status === "paid").length,
  };

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={rows.length ? <DownloadLink href="/invoices/export">{t("exportCsv")}</DownloadLink> : null}
      />
      {rows.length === 0 ? (
        <EmptyState icon={FileText} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <div className="flex flex-col gap-6 sm:gap-8">
          <StatSummary
            stats={[
              {
                label: t("statuses.issued"),
                value: <Money cents={due.cents} locale={locale} />,
                caption: t("count", { count: due.count }),
              },
              {
                label: t("statuses.overdue"),
                value: (
                  <span className={cn(overdue.count > 0 && "text-danger")}>
                    <Money cents={overdue.cents} locale={locale} />
                  </span>
                ),
                caption: overdue.count ? t("count", { count: overdue.count }) : t("noneOverdue"),
              },
              {
                label: t("paidTotal"),
                value: <Money cents={paid.cents} locale={locale} />,
                caption: t("count", { count: paid.count }),
              },
            ]}
          />

          <div className="bg-surface border-border shadow-card overflow-hidden rounded-xl border">
            <div
              aria-hidden
              className={cn(
                "bg-sidebar border-border text-muted hidden h-10 border-b px-5 text-[12.5px] font-medium",
                COLUMNS,
              )}
            >
              <span>{t("columns.number")}</span>
              <span>{t("columns.aircraft")}</span>
              <span>{t("columns.date")}</span>
              <span>{t("columns.due")}</span>
              <span className="text-right">{t("columns.amount")}</span>
              <span>{t("columns.status")}</span>
              <span />
            </div>
            <ul className="divide-border divide-y">
              {rows.map((r) => {
                const status = shown(r);
                const voided = r.status === "void";
                const view = r.fileId ? `/files/${r.fileId}?inline=1` : r.holdingCompanyId ? `/invoices/${r.id}` : null;
                const download = r.fileId ? `/files/${r.fileId}` : r.holdingCompanyId ? `/invoices/${r.id}/pdf` : null;
                return (
                  <li
                    key={r.id}
                    className={cn(
                      "hover:bg-surface-sunken grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3.5 text-sm transition-colors sm:px-5 md:h-14 md:py-0",
                      COLUMNS,
                    )}
                  >
                    <span className="min-w-0 truncate font-medium">{r.number}</span>
                    <span className="text-muted col-start-1 row-start-2 min-w-0 truncate text-[13px] md:col-auto md:row-auto md:text-sm">
                      <span className="md:text-text">{r.registration}</span>
                      <span className="md:hidden"> · {day(r.issuedOn)}</span>
                    </span>
                    <span className="text-muted tabular hidden md:block">{day(r.issuedOn)}</span>
                    <span className="text-muted tabular hidden md:block">
                      {r.dueOn && r.status === "issued" ? day(r.dueOn) : "—"}
                    </span>
                    <span
                      className={cn(
                        "tabular col-start-2 row-start-1 text-right whitespace-nowrap md:col-auto md:row-auto",
                        voided && "text-muted line-through",
                      )}
                    >
                      {formatMoney(r.totalCents, r.currency, locale)}
                      {status === "partial" ? (
                        <span className="text-muted block text-xs">
                          {t("left", { amount: formatMoney(r.totalCents - r.paidCents, r.currency, locale) })}
                        </span>
                      ) : null}
                    </span>
                    <span className="col-start-2 row-start-2 justify-self-end md:col-auto md:row-auto md:justify-self-start">
                      <Badge tone={TONE[status]}>{t(`statuses.${status}`)}</Badge>
                    </span>
                    {view && download ? (
                      <span className="col-span-2 -mb-1 -ml-2 flex gap-0.5 md:col-auto md:m-0 md:justify-end">
                        <Button asChild size="sm" variant="ghost" className="md:size-8 md:px-0">
                          {r.fileId ? (
                            <a
                              href={view}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={t("viewNumber", { number: r.number })}
                            >
                              <Eye aria-hidden />
                              <span className="md:sr-only">{t("view")}</span>
                            </a>
                          ) : (
                            <Link href={`/invoices/${r.id}`} aria-label={t("viewNumber", { number: r.number })}>
                              <Eye aria-hidden />
                              <span className="md:sr-only">{t("view")}</span>
                            </Link>
                          )}
                        </Button>
                        <Button asChild size="sm" variant="ghost" className="md:size-8 md:px-0">
                          <a href={download} aria-label={t("downloadNumber", { number: r.number })}>
                            <Download aria-hidden />
                            <span className="md:sr-only">{t("download")}</span>
                          </a>
                        </Button>
                      </span>
                    ) : (
                      <span className="hidden md:block" />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
