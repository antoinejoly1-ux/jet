import { ChevronRight, PlaneTakeoff, Receipt } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { StatSummary } from "@/components/billing/stat-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TableCard, TD, TH, THead, TR } from "@/components/ui/table";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours, formatMoney } from "@/lib/format";
import { listManagedInvoices, listToInvoice } from "@/lib/services/billing";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("billing") };
}

const TONE = { issued: "accent", paid: "success", void: "neutral" } as const;

/**
 * For the people who run a holding company's books: flights approved by
 * Univair, ready to invoice, and the invoices already issued.
 */
export default async function BillingPage() {
  const viewer = await requireAccess();
  if (!viewer.managedCompanyIds?.length) redirect("/");
  const t = await getTranslations("billing");
  const ti = await getTranslations("invoices");
  const format = await getFormatter();
  const locale = await getLocale();
  const [toInvoice, issued] = await Promise.all([listToInvoice(db, viewer), listManagedInvoices(db, viewer)]);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: OPERATOR_TIME_ZONE });
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });
  const today = zonedDay(new Date());
  const sum = (status: "issued" | "paid") => {
    const group = issued.filter((i) => i.status === status && i.currency === "CAD");
    return { cents: group.reduce((a, i) => a + i.totalCents, 0), count: group.length };
  };
  const receivable = sum("issued");
  const paid = sum("paid");

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={viewer.managedCompanyIds.map((id) => (
          <Button key={id} asChild size="sm" variant="secondary">
            <Link href={`/results/${id}`}>{t("results")}</Link>
          </Button>
        ))}
      />
      <div className="flex flex-col gap-8">
        <StatSummary
          stats={[
            {
              label: t("stats.toInvoice"),
              value: <span className="tabular">{toInvoice.length}</span>,
              caption: t("stats.toInvoiceCaption", { count: toInvoice.length }),
            },
            {
              label: t("stats.receivable"),
              value: <Money cents={receivable.cents} locale={locale} />,
              caption: t("stats.count", { count: receivable.count }),
            },
            {
              label: t("stats.paid"),
              value: <Money cents={paid.cents} locale={locale} />,
              caption: t("stats.count", { count: paid.count }),
            },
          ]}
        />

        <section aria-labelledby="to-invoice">
          {toInvoice.length === 0 ? (
            <>
              <h2 id="to-invoice" className="sr-only">
                {t("toInvoice", { count: 0 })}
              </h2>
              <EmptyState icon={Receipt} title={t("emptyTitle")} body={t("emptyBody")} />
            </>
          ) : (
            <Card className="p-0 sm:p-0">
              <CardHeader
                id="to-invoice"
                title={t("toInvoice", { count: toInvoice.length })}
                description={t("emptyBody")}
                className="mb-0 px-5 pt-5 pb-4 sm:px-6"
              />
              <ul className="divide-border border-border divide-y border-t">
                {toInvoice.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/billing/${r.id}`}
                      className="hover:bg-surface-sunken flex items-center gap-3 px-5 py-3.5 transition-colors sm:gap-4 sm:px-6"
                    >
                      <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                        <PlaneTakeoff className="size-4" strokeWidth={1.75} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {r.registration} · {r.fromAirport} → {r.toAirport}
                        </span>
                        <span className="text-muted block truncate text-[13px]">
                          {when(r.departsAt)} · {formatHours(r.flightMinutes, locale)} · {r.ownerName ?? "—"}
                        </span>
                      </span>
                      <span className="text-accent hidden items-center gap-1 text-sm font-medium sm:flex">
                        {t("prepare")}
                      </span>
                      <ChevronRight className="text-faint size-4 shrink-0" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>

        <section aria-labelledby="issued-invoices">
          <div className="mb-4">
            <h2 id="issued-invoices" className="text-[17px] leading-7 font-normal">
              {t("issued")}
            </h2>
            <p className="text-muted mt-0.5 text-sm">{t("issuedBody")}</p>
          </div>
          {issued.length === 0 ? (
            <p className="border-border text-muted rounded-xl border px-5 py-10 text-center text-sm">{t("noIssued")}</p>
          ) : (
            <TableCard>
              <Table>
                <THead>
                  <tr>
                    <TH>{t("columns.number")}</TH>
                    <TH className="hidden md:table-cell">{t("columns.owner")}</TH>
                    <TH className="hidden lg:table-cell">{t("columns.aircraft")}</TH>
                    <TH className="hidden sm:table-cell">{t("columns.date")}</TH>
                    <TH numeric>{t("columns.amount")}</TH>
                    <TH className="w-px">
                      <span className="sr-only sm:not-sr-only">{t("columns.status")}</span>
                    </TH>
                  </tr>
                </THead>
                <tbody>
                  {issued.map((i) => {
                    const overdue = i.status === "issued" && !!i.dueOn && i.dueOn < today;
                    const voided = i.status === "void";
                    return (
                      <TR key={i.id}>
                        <TD className="py-2.5">
                          <Link href={`/invoices/${i.id}`} className="font-medium whitespace-nowrap hover:underline">
                            {i.number}
                          </Link>
                          <span className="text-muted block text-[13px] md:hidden">
                            {i.ownerName} · {day(i.issuedOn)}
                          </span>
                        </TD>
                        <TD className="hidden max-w-56 truncate md:table-cell">{i.ownerName}</TD>
                        <TD className="text-muted hidden lg:table-cell">{i.registration}</TD>
                        <TD className="text-muted tabular hidden whitespace-nowrap sm:table-cell">{day(i.issuedOn)}</TD>
                        <TD numeric className={cn("whitespace-nowrap", voided && "text-muted line-through")}>
                          {formatMoney(i.totalCents, i.currency, locale)}
                        </TD>
                        <TD>
                          <span className="flex justify-end gap-1.5 sm:justify-start">
                            {overdue ? (
                              <Badge tone="danger">{ti("overdue")}</Badge>
                            ) : (
                              <Badge tone={TONE[i.status]}>{ti(`statuses.${i.status}`)}</Badge>
                            )}
                          </span>
                        </TD>
                      </TR>
                    );
                  })}
                </tbody>
              </Table>
            </TableCard>
          )}
        </section>
      </div>
    </>
  );
}
