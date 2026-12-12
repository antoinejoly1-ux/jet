import { Building2, ChevronRight, Wallet } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { AreaChart } from "@/components/ui/area-chart";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { DownloadLink } from "@/components/ui/download-link";
import { EmptyState } from "@/components/ui/empty-state";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TableCard, TD, TH, THead, TR } from "@/components/ui/table";
import { ReserveBars } from "@/components/billing/reserve-bars";
import { YearTabs } from "@/components/billing/year-tabs";
import { lacksFinanceAccess, NoFinanceAccess } from "@/components/billing/no-finance-access";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { lang } from "@/lib/locale";
import { getOwnerFinances } from "@/lib/services/budgets";
import { listOwnerCompanies } from "@/lib/services/pnl";
import { listOwnerReserves } from "@/lib/services/reserves";
import { listOwnerTransactions } from "@/lib/services/statements";
import { ledgerCategory, ledgerText } from "@/lib/ledger-labels";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("finances") };
}

/** How many transactions show before « Tout afficher ». */
const RECENT = 12;

/** A page section's title and line, between the cards. */
function SectionTitle({ id, title, body }: { id: string; title: string; body?: string }) {
  return (
    <div className="mb-4">
      <h2 id={id} className="text-[17px] leading-7 font-normal">
        {title}
      </h2>
      {body ? <p className="text-muted mt-0.5 max-w-2xl text-sm leading-relaxed">{body}</p> : null}
    </div>
  );
}

export default async function FinancesPage({ searchParams }: PageProps<"/finances">) {
  const viewer = await requireAccess();
  if (lacksFinanceAccess(viewer))
    return (
      <NoFinanceAccess title={(await getTranslations("nav.items"))("finances")} staff={Boolean(viewer.staffRole)} />
    );
  const t = await getTranslations("finances");
  const tres = await getTranslations("reserves");
  const locale = lang(await getLocale());
  const format = await getFormatter();
  const { year: yearParam, all } = await searchParams;
  const now = new Date();
  const thisYear = now.getFullYear();
  const year = Number(typeof yearParam === "string" ? yearParam : "") || thisYear;
  const showAll = all === "1";
  const [shares, reserves, companies, transactions] = await Promise.all([
    getOwnerFinances(db, viewer, year),
    listOwnerReserves(db, viewer),
    listOwnerCompanies(db, viewer),
    listOwnerTransactions(db, viewer, year),
  ]);
  const money = (cents: number, currency: "CAD" | "USD" = "CAD") => formatMoney(cents, currency, locale);
  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const monthShort = (m: number) =>
    format.dateTime(new Date(Date.UTC(year, m - 1, 15)), { month: "short", timeZone: "UTC" }).replace(".", "");
  const monthNarrow = (m: number) =>
    format.dateTime(new Date(Date.UTC(year, m - 1, 15)), { month: "narrow", timeZone: "UTC" });
  const day = (iso: string) =>
    format.dateTime(new Date(`${iso}T12:00:00`), { day: "numeric", month: "short", year: "numeric" });
  const yearHref = (y: number) => `/finances?year=${y}`;
  // How far into the year we are: a category near its plan in December is on track, not a worry.
  const elapsed =
    year < thisYear
      ? 1
      : year > thisYear
        ? 0
        : (now.getTime() - Date.UTC(year, 0, 1)) / (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1));

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            <DownloadLink href={`/finances/export?year=${year}`}>{t("exportCsv")}</DownloadLink>
            <YearTabs label={t("year")} year={year} years={[thisYear, thisYear - 1, thisYear - 2]} href={yearHref} />
          </>
        }
      />
      {shares.length === 0 ? (
        <EmptyState icon={Wallet} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <div className="flex flex-col gap-12">
          {shares.map((s) => {
            const remaining = s.totals.plannedCents - s.totals.spentCents;
            const used = s.published && s.totals.plannedCents > 0 ? s.totals.spentCents / s.totals.plannedCents : null;
            const peak = s.months.reduce((a, m) => (m.costCents > a.costCents ? m : a), s.months[0]!);
            const reserve = reserves.find((r) => r.registration === s.registration);
            // Costs only: payments show in « To pay », taxes are labelled as such (they aren't in « Spent »).
            const rows = transactions.filter((r) => r.registration === s.registration && r.kind !== "payment");
            const shown = showAll ? rows : rows.slice(0, RECENT);
            const categories = s.rows.filter((r) => r.plannedCents > 0 || r.spentCents !== 0);
            return (
              <section key={s.shareId} aria-labelledby={`fin-${s.shareId}`} className="flex flex-col gap-4 sm:gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id={`fin-${s.shareId}`} className="text-[17px] leading-7 font-normal">
                    {s.registration} <span className="text-muted">· {s.model}</span>
                  </h2>
                  <DownloadLink href={`/finances/statement?share=${s.shareId}&year=${year}`}>
                    {t("statementPdf", { year })}
                  </DownloadLink>
                </div>
                {!s.published ? <Alert>{t("notPublished", { year })}</Alert> : null}

                {/* The balance card: what's been spent this year, and the curve of it month by month. */}
                <Card className="overflow-hidden p-0 sm:p-0">
                  <div className="flex flex-col gap-4 px-5 pt-5 sm:flex-row sm:items-start sm:justify-between sm:px-6 sm:pt-6">
                    <div className="min-w-0">
                      <p className="text-muted text-[13px] font-medium">{t("spentIn", { year })}</p>
                      <p className="mt-1.5 text-[34px] leading-10 font-normal tracking-[-0.02em] sm:text-[40px] sm:leading-[48px]">
                        <Money cents={s.totals.spentCents} currency={s.currency} locale={locale} />
                      </p>
                      <p className="text-muted mt-1 text-sm">
                        {s.published
                          ? t("ofPlanned", { amount: money(s.totals.plannedCents, s.currency) })
                          : t("noBudgetYet", { year })}
                        {used !== null ? ` · ${t("budgetUsed", { percent: percent(used) })}` : ""}
                      </p>
                    </div>
                    {peak.costCents > 0 ? (
                      <p className="text-muted tabular hidden text-[13px] sm:block sm:pt-1 sm:text-right">
                        {t("peak", { amount: money(peak.costCents, s.currency) })}
                      </p>
                    ) : null}
                  </div>
                  <div className="mt-6">
                    <AreaChart
                      label={t("byMonth")}
                      values={s.months.map((m) => m.costCents)}
                      points={s.months.map((m) => ({
                        label: `${format.dateTime(new Date(Date.UTC(year, m.month - 1, 15)), {
                          month: "long",
                          year: "numeric",
                          timeZone: "UTC",
                        })}${year === thisYear && m.month === now.getMonth() + 1 ? ` (${t("toDate")})` : ""}`,
                        value: money(m.costCents, s.currency),
                      }))}
                      height={150}
                      className="block"
                    />
                    {/* Month labels sit under the curve's points: the first and last flush with the edges. */}
                    <div aria-hidden className="border-border text-muted relative h-10 border-t text-[11px]">
                      {s.months.map((m, i) => {
                        const x = (i / Math.max(1, s.months.length - 1)) * 100;
                        const edge =
                          i === 0
                            ? "translate-x-0 pl-2 sm:pl-6"
                            : i === s.months.length - 1
                              ? "-translate-x-full pr-2 sm:pr-6"
                              : "-translate-x-1/2";
                        return (
                          <span key={m.month} className={cn("absolute top-3", edge)} style={{ left: `${x}%` }}>
                            <span className="sm:hidden">{monthNarrow(m.month)}</span>
                            <span className="hidden sm:inline">{monthShort(m.month)}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  {/* The curve's numbers, for screen readers. */}
                  <table className="sr-only">
                    <caption>{t("byMonth")}</caption>
                    <tbody>
                      {s.months.map((m) => (
                        <tr key={m.month}>
                          <th scope="row">{monthShort(m.month)}</th>
                          <td>{money(m.costCents, s.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>

                <InstrumentStrip className={reserve ? undefined : "lg:grid-cols-3"}>
                  <Instrument
                    label={t("planned")}
                    value={
                      s.published ? (
                        <Money cents={s.totals.plannedCents} currency={s.currency} locale={locale} round />
                      ) : (
                        "—"
                      )
                    }
                  />
                  <Instrument
                    label={t("remaining")}
                    value={
                      s.published ? (
                        <span className={cn(remaining < 0 && "text-danger")}>
                          <Money cents={remaining} currency={s.currency} locale={locale} round />
                        </span>
                      ) : (
                        "—"
                      )
                    }
                    meter={used === null ? null : Math.max(0, 1 - used)}
                  />
                  <Instrument
                    label={t("billed")}
                    value={<Money cents={s.totals.billedCents} currency={s.currency} locale={locale} round />}
                    caption={t("billedHint", { year })}
                  />
                  {reserve ? (
                    <Instrument
                      label={t("reservesMine")}
                      value={<Money cents={reserve.mineCents} locale={locale} round />}
                      caption={t("reservesMineCaption", { total: money(reserve.totalCents) })}
                    />
                  ) : null}
                </InstrumentStrip>
                {/* How the figures fit: what was spent, what was invoiced, what's left to pay. */}
                <Card className="p-0 sm:p-0">
                  <h3 className="sr-only">{t("howFiguresFit")}</h3>
                  <dl className="divide-border grid grid-cols-1 divide-y text-sm md:grid-cols-3 md:divide-x md:divide-y-0">
                    <div className="px-5 py-4 sm:px-6">
                      <dt className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{t("spent")}</span>
                        <span className="tabular font-medium">{money(s.totals.spentCents, s.currency)}</span>
                      </dt>
                      <dd className="text-muted mt-2 flex flex-col gap-1 text-[13px]">
                        <span className="flex justify-between gap-3">
                          <span>{t("fit.fromInvoices")}</span>
                          <span className="tabular">{money(s.totals.invoicedCostCents, s.currency)}</span>
                        </span>
                        <span className="flex justify-between gap-3">
                          <span>{t("fit.direct")}</span>
                          <span className="tabular">{money(s.totals.notInvoicedCents, s.currency)}</span>
                        </span>
                      </dd>
                    </div>
                    <div className="px-5 py-4 sm:px-6">
                      <dt className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{t("billed")}</span>
                        <span className="tabular font-medium">{money(s.totals.billedCents, s.currency)}</span>
                      </dt>
                      <dd className="text-muted mt-2 flex flex-col gap-1 text-[13px]">
                        <span className="flex justify-between gap-3">
                          <span>{t("fit.beforeTaxes")}</span>
                          <span className="tabular">
                            {money(s.totals.billedCents - s.totals.taxesCents, s.currency)}
                          </span>
                        </span>
                        <span className="flex justify-between gap-3">
                          <span>{t("fit.taxes")}</span>
                          <span className="tabular">{money(s.totals.taxesCents, s.currency)}</span>
                        </span>
                      </dd>
                    </div>
                    <div className="px-5 py-4 sm:px-6">
                      <dt className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{t("toPay")}</span>
                        <span className={cn("tabular font-medium", s.totals.toPayCents > 0 && "text-accent")}>
                          {money(s.totals.toPayCents, s.currency)}
                        </span>
                      </dt>
                      <dd className="text-muted mt-2 flex flex-col gap-1 text-[13px]">
                        <span className="flex justify-between gap-3">
                          <span>{t("fit.invoiced")}</span>
                          <span className="tabular">{money(s.totals.billedCents, s.currency)}</span>
                        </span>
                        <span className="flex justify-between gap-3">
                          <span>{t("fit.paid")}</span>
                          <span className="tabular">−{money(s.totals.paidCents, s.currency)}</span>
                        </span>
                      </dd>
                    </div>
                  </dl>
                  <p className="text-muted border-border border-t px-5 py-3 text-[12.5px] leading-relaxed sm:px-6">
                    {t("fitNote", { year })}
                  </p>
                </Card>

                {categories.length ? (
                  <Card>
                    <CardHeader title={t("byCategory")} />
                    <ul className="grid grid-cols-1 gap-x-10 gap-y-5 md:grid-cols-2">
                      {categories.map((r) => {
                        const ratio = r.plannedCents > 0 ? r.spentCents / r.plannedCents : null;
                        const tone =
                          ratio === null
                            ? "bg-accent"
                            : ratio > 1
                              ? "bg-danger"
                              : ratio > 0.9 && ratio > elapsed + 0.1
                                ? "bg-warning"
                                : "bg-accent";
                        const name = locale === "en" ? r.nameEn : r.nameFr;
                        return (
                          <li key={r.categoryId}>
                            <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
                              <span className="truncate">{name}</span>
                              <span className="tabular shrink-0">
                                {money(r.spentCents, s.currency)}
                                {s.published && r.plannedCents > 0 ? (
                                  <span className="text-muted"> / {money(r.plannedCents, s.currency)}</span>
                                ) : null}
                              </span>
                            </div>
                            <div
                              className="bg-surface-muted h-1.5 overflow-hidden rounded-full"
                              role="meter"
                              aria-label={name}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={ratio === null ? undefined : Math.round(ratio * 100)}
                            >
                              <div
                                className={`h-full rounded-full ${tone}`}
                                style={{ width: `${ratio === null ? 100 : Math.min(100, ratio * 100)}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                ) : null}

                <section aria-labelledby={`tx-${s.shareId}`} className="mt-4">
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <h3 id={`tx-${s.shareId}`} className="text-[17px] leading-7 font-normal">
                        {t("transactions")}
                      </h3>
                      <p className="text-muted mt-0.5 text-sm">{t("transactionsBody", { year })}</p>
                    </div>
                  </div>
                  {rows.length === 0 ? (
                    <p className="border-border text-muted rounded-xl border px-5 py-10 text-center text-sm">
                      {t("noTransactions", { year })}
                    </p>
                  ) : (
                    <TableCard>
                      <Table className="table-fixed">
                        <THead>
                          <tr>
                            <TH className="hidden w-36 sm:table-cell">{t("date")}</TH>
                            <TH>{t("description")}</TH>
                            <TH className="hidden w-52 md:table-cell">{t("category")}</TH>
                            <TH numeric className="w-32 sm:w-40">
                              {t("amount")}
                            </TH>
                          </tr>
                        </THead>
                        <tbody>
                          {shown.map((r, i) => {
                            const category = ledgerCategory(r, locale) ?? t("uncategorized");
                            const text = ledgerText(r, locale) || category;
                            return (
                              <TR key={`${r.occurredOn}-${i}`}>
                                <TD className="text-muted tabular hidden whitespace-nowrap sm:table-cell">
                                  {day(r.occurredOn)}
                                </TD>
                                <TD className="py-2.5">
                                  {r.labelKey && r.invoiceId ? (
                                    <Link
                                      href={`/invoices/${r.invoiceId}`}
                                      className="decoration-border hover:decoration-text block underline underline-offset-4 md:truncate"
                                    >
                                      {text}
                                    </Link>
                                  ) : (
                                    <span className="block md:truncate">{text}</span>
                                  )}
                                  <span className="text-muted block truncate text-[13px] md:hidden">
                                    <span className="sm:hidden">{day(r.occurredOn)} · </span>
                                    {category}
                                  </span>
                                </TD>
                                <TD className="hidden md:table-cell">
                                  <span className="flex items-center gap-1.5">
                                    <Badge className="max-w-full truncate">{category}</Badge>
                                    {r.reversesId ? <Badge tone="warning">{t("reversal")}</Badge> : null}
                                  </span>
                                </TD>
                                <TD numeric className="whitespace-nowrap">
                                  {money(r.amountCents, r.currency)}
                                </TD>
                              </TR>
                            );
                          })}
                        </tbody>
                      </Table>
                      {rows.length > RECENT ? (
                        <div className="border-border border-t px-5 py-3 text-sm">
                          <Link
                            href={
                              (showAll
                                ? `/finances?year=${year}`
                                : `/finances?year=${year}&all=1#tx-${s.shareId}`) as Route
                            }
                            className="text-accent font-medium hover:underline"
                          >
                            {showAll ? t("showLess") : t("showAll", { count: rows.length })}
                          </Link>
                        </div>
                      ) : null}
                    </TableCard>
                  )}
                </section>
              </section>
            );
          })}
        </div>
      )}

      {reserves.length ? (
        <section aria-labelledby="reserves-title" className="mt-14">
          <SectionTitle id="reserves-title" title={tres("title")} body={tres("ownerBody")} />
          <div className={cn("grid grid-cols-1 gap-4", reserves.length > 1 && "lg:grid-cols-2")}>
            {reserves.map((r) => (
              <Card key={r.aircraftId}>
                <CardHeader
                  title={
                    <>
                      {r.registration} <span className="text-muted font-normal">· {r.model}</span>
                    </>
                  }
                  description={tres("totalWithPart", { total: money(r.totalCents), part: money(r.mineCents) })}
                  className="mb-5"
                />
                <ReserveBars
                  components={r.components}
                  locale={locale}
                  shareBp={r.percentageBp}
                  className={reserves.length === 1 ? "md:grid-cols-2" : undefined}
                />
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {companies.length ? (
        <section aria-labelledby="companies-title" className="mt-14">
          <SectionTitle id="companies-title" title={tres("companiesTitle")} body={tres("companiesBody")} />
          <ul className="bg-surface border-border shadow-card divide-border divide-y overflow-hidden rounded-xl border">
            {companies.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/results/${c.id}?year=${year}`}
                  className="hover:bg-surface-sunken flex items-center gap-3 px-5 py-4 transition-colors"
                >
                  <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                    <Building2 className="size-4" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-medium">
                    {tres("companyResults", { name: c.legalName })}
                  </span>
                  <ChevronRight className="text-faint size-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
