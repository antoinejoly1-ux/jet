import { FileText, Plus, Search } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { InvoiceActions } from "@/components/admin/invoice-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { DownloadLink } from "@/components/ui/download-link";
import { PageHeader } from "@/components/ui/page-header";
import { StatSummary } from "@/components/billing/stat-summary";
import { Select } from "@/components/ui/select";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { listInvoicesPage } from "@/lib/services/invoices";
import { zonedDay } from "@/lib/time";
import { recordPaymentAction, reversePaymentAction, voidInvoiceAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("invoices") };
}

const TONE = { issued: "accent", partial: "warning", paid: "success", void: "neutral" } as const;

/** A link that covers its whole row, so the row is one click target (the "⋯" menu sits above it). */
const rowLink = "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none";

export default async function AdminInvoicesPage({ searchParams }: PageProps<"/admin/invoices">) {
  const viewer = await requireStaff();
  const t = await getTranslations("invoices");
  const format = await getFormatter();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const status = str("status");
  const year = Number(str("year")) || undefined;
  const q = str("q");
  const page = Number(str("page")) || 1;

  if (!can(viewer, "finance:read")) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={FileText} title={t("noAccessTitle")} body={t("noAccessBody")} />
      </>
    );
  }
  const list = await listInvoicesPage(db, viewer, { status, year, q, page });
  const rows = list.rows;
  const canWrite = can(viewer, "finance:write");
  const today = zonedDay(new Date());
  // Due within a week: shown in amber before it turns overdue.
  const dueSoon = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const thisYear = Number(today.slice(0, 4));
  const money = (c: number) => formatMoney(c, "CAD", viewer.locale);
  const pageHref = (p: number) =>
    `/admin/invoices?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), ...(year ? { year: String(year) } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            <DownloadLink
              href={`/admin/invoices/export?${new URLSearchParams({ status, q, ...(year ? { year: String(year) } : {}) })}`}
            >
              {t("exportCsv")}
            </DownloadLink>
            {canWrite ? (
              <Button asChild size="sm">
                <Link href="/admin/invoices/new">
                  <Plus aria-hidden />
                  {t("new")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      {str("created") ? (
        <div className="mb-4">
          <Alert tone="success">{t("created")}</Alert>
        </div>
      ) : null}
      <StatSummary
        className="mb-8"
        stats={[
          {
            label: t("receivable"),
            value: money(list.receivableCents),
            caption: t("openCount", { count: list.receivableCount }),
          },
          {
            label: t("overdueTotal"),
            value: <span className={list.overdueCount ? "text-danger" : undefined}>{money(list.overdueCents)}</span>,
            caption: list.overdueCount ? (
              <Link href="/admin/invoices?status=overdue" className="text-danger underline underline-offset-4">
                {t("openCount", { count: list.overdueCount })}
              </Link>
            ) : (
              t("noneOverdue")
            ),
          },
        ]}
      />
      <form role="search" className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full sm:w-auto sm:min-w-56 sm:flex-1">
          <Search
            className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            name="q"
            type="search"
            defaultValue={q}
            placeholder={t("searchPlaceholder")}
            aria-label={t("search")}
            className="pl-9"
          />
        </div>
        <Select
          name="status"
          defaultValue={status}
          aria-label={t("status")}
          className="min-w-0 flex-1 basis-40 sm:w-44 sm:flex-none sm:basis-auto"
        >
          <option value="">{t("allStatuses")}</option>
          {(["issued", "overdue", "paid", "void"] as const).map((s) => (
            <option key={s} value={s}>
              {s === "overdue" ? t("overdue") : t(`statuses.${s}`)}
            </option>
          ))}
        </Select>
        <Select
          name="year"
          defaultValue={year ? String(year) : ""}
          aria-label={t("year")}
          className="min-w-0 flex-1 basis-40 sm:w-52 sm:flex-none sm:basis-auto"
        >
          <option value="">{t("allYears")}</option>
          {[thisYear, thisYear - 1, thisYear - 2].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary" className="max-sm:w-full">
          {t("filter")}
        </Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState icon={FileText} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <ul className="bg-surface divide-border border-border shadow-card divide-y rounded-xl border">
          {rows.map((r) => {
            const open = r.holdingCompanyId
              ? { href: `/admin/invoices/${r.id}`, external: false }
              : r.fileId
                ? { href: `/files/${r.fileId}?inline=1`, external: true }
                : null;
            const soon = r.status === "issued" && !r.overdue && !!r.dueOn && r.dueOn <= dueSoon;
            const when =
              r.status === "issued" && r.dueOn
                ? t("dueShort", { date: day(r.dueOn) })
                : r.status === "paid" && r.paidOn
                  ? t("paidShort", { date: day(r.paidOn) })
                  : r.status === "void"
                    ? (r.voidReason ?? "")
                    : "";
            const whenTone = r.overdue ? "text-danger font-medium" : soon ? "text-warning" : "text-muted";
            return (
              <li
                key={r.id}
                className="hover:bg-surface-sunken relative flex items-center gap-3 px-4 py-3.5 transition-colors first:rounded-t-xl last:rounded-b-xl sm:gap-4 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    {open ? (
                      open.external ? (
                        <a
                          href={open.href}
                          target="_blank"
                          rel="noreferrer"
                          className={`text-sm font-medium ${rowLink}`}
                        >
                          {r.number}
                        </a>
                      ) : (
                        <Link href={open.href as Route} className={`text-sm font-medium ${rowLink}`}>
                          {r.number}
                        </Link>
                      )
                    ) : (
                      <span className="text-sm font-medium">{r.number}</span>
                    )}
                    <Badge tone={TONE[r.state]}>{t(`statuses.${r.state}`)}</Badge>
                    {r.overdue ? <Badge tone="danger">{t("overdue")}</Badge> : null}
                  </p>
                  <p className="text-muted mt-0.5 truncate text-[13px]">
                    {r.registration} · {r.ownerName}
                    <span className="max-sm:hidden"> · {day(r.issuedOn)}</span>
                  </p>
                  {/* On a phone the due date gets its own line: it's what finance looks for. */}
                  {when ? <p className={`mt-0.5 truncate text-[13px] sm:hidden ${whenTone}`}>{when}</p> : null}
                </div>
                <span className={`hidden w-40 shrink-0 truncate text-right text-[13px] sm:block ${whenTone}`}>
                  {when}
                </span>
                <span className="w-24 shrink-0 text-right sm:w-32">
                  <span
                    className={`tabular block text-sm font-medium ${r.status === "void" ? "text-muted line-through" : ""}`}
                  >
                    {formatMoney(r.totalCents, r.currency, viewer.locale)}
                  </span>
                  {r.state === "partial" ? (
                    <span className="text-muted tabular block text-xs">
                      {t("balanceShort", {
                        amount: formatMoney(r.totalCents - r.paidCents, r.currency, viewer.locale),
                      })}
                    </span>
                  ) : null}
                </span>
                <span className="flex w-9 shrink-0 justify-end">
                  {canWrite && r.status !== "void" ? (
                    <InvoiceActions
                      invoice={{
                        number: r.number,
                        status: r.status,
                        totalCents: r.totalCents,
                        paidCents: r.paidCents,
                        currency: r.currency,
                        open,
                        payments: r.payments,
                      }}
                      today={today}
                      recordPayment={recordPaymentAction.bind(null, r.id)}
                      reversePayment={reversePaymentAction.bind(null, r.id)}
                      voidAction={voidInvoiceAction.bind(null, r.id)}
                    />
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {list.pages > 1 ? (
        <nav aria-label={t("pagination")} className="mt-4 flex items-center justify-between gap-3 text-[13px]">
          {list.page > 1 ? (
            <Button asChild size="sm" variant="secondary">
              <Link href={pageHref(list.page - 1) as Route}>{t("previous")}</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-muted">{t("pageOf", { page: list.page, pages: list.pages })}</span>
          {list.page < list.pages ? (
            <Button asChild size="sm" variant="secondary">
              <Link href={pageHref(list.page + 1) as Route}>{t("next")}</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
