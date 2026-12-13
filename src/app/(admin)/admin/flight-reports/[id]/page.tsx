import { FlapCode } from "@/components/flights/route-codes";
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, FileText, ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ReviewForms } from "@/components/billing/review-forms";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { aircraftPhotoUrl } from "@/lib/aircraft-photo-url";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours, formatMoney } from "@/lib/format";
import { NotFoundError } from "@/lib/services/errors";
import { getReportForReview } from "@/lib/services/flight-reports";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { approveReportAction, issueInvoiceAction, returnReportAction } from "../actions";
import { InvoicePreview } from "@/components/billing/invoice-preview";
import { Button } from "@/components/ui/button";
import { PersonAvatar } from "@/components/ui/person";
import { canIssueInvoicesFor } from "@/lib/auth/policy";
import { previewInvoice } from "@/lib/services/billing";
import { StatusBadge } from "@/components/ui/status-badge";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("flightReports"))("detailTitle") };
}

/** One flight report: what the pilot declared, the receipts, and what it comes to at the aircraft's rate. */
export default async function FlightReportPage({ params }: PageProps<"/admin/flight-reports/[id]">) {
  const viewer = await requireStaff();
  const { id } = await params;
  const t = await getTranslations("flightReports");
  const tr = await getTranslations("rates");
  const tp = await getTranslations("pilot.form");
  const ti = await getTranslations("invoiceDetail");
  const format = await getFormatter();
  const { report, expenses, rate, charges, fuelIncluded, shareOptions } = await getReportForReview(
    db,
    viewer,
    id,
  ).catch((e) => (e instanceof NotFoundError ? notFound() : Promise.reject(e)));
  const cad = (c: number) => formatMoney(c, "CAD", viewer.locale);
  // The invoice it becomes: to issue once approved, or issued with the approval when this person can.
  const draft = !report.invoiceId ? await previewInvoice(db, viewer, report.id).catch(() => null) : null;
  const issuable = Boolean(draft?.company && draft.rate && canIssueInvoicesFor(viewer, draft.company.id));
  const money = (c: number, currency: "CAD" | "USD") => formatMoney(c, currency, viewer.locale);
  // In CAD: fixed at approval; until then CAD receipts count and USD ones are shown apart.
  const cadOf = (e: (typeof expenses)[number]) => e.amountCadCents ?? (e.currency === "CAD" ? e.amountCents : null);
  const declaredCad = expenses.reduce((s, e) => s + (cadOf(e) ?? 0), 0);
  const pendingUsd = expenses.filter((e) => cadOf(e) === null).reduce((s, e) => s + e.amountCents, 0);
  const isIncluded = (e: (typeof expenses)[number]) => fuelIncluded && e.category === "fuel";
  const billedExpenses = expenses.filter((e) => !isIncluded(e));
  const billedCad = billedExpenses.reduce((s, e) => s + (cadOf(e) ?? 0), 0);
  const billedUsdPending = billedExpenses.filter((e) => cadOf(e) === null).reduce((s, e) => s + e.amountCents, 0);
  const includedFuel = expenses.filter(isIncluded);
  const hasUsd = expenses.some((e) => e.currency === "USD");
  const pct = (bp: number) => format.number(bp / 10000, { style: "percent", maximumFractionDigits: 2 });

  const departs = format.dateTime(report.departsAt, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: OPERATOR_TIME_ZONE,
  });

  const time = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: OPERATOR_TIME_ZONE });

  return (
    <>
      <Link
        href="/admin/flight-reports"
        className="text-muted hover:text-text mb-3 -ml-1 inline-flex h-9 items-center gap-1 rounded-md pr-2 text-[13px] font-medium transition-colors"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {t("title")}
      </Link>
      <PageHeader
        eyebrow={
          <>
            <span className="text-text">{report.registration}</span>
            <StatusBadge kind="report" status={report.status} />
          </>
        }
        title={`${report.fromAirport} → ${report.toAirport}`}
        description={
          <span className="flex items-start gap-2">
            {report.pilotName ? (
              <span className="mt-0.5 shrink-0">
                <PersonAvatar name={report.pilotName} image={report.pilotImage} />
              </span>
            ) : null}
            {/* Same shape as everywhere else: « mercredi 28 octobre 2026, 9 h 00 ». */}
            <span>{t("filedBy", { pilot: report.pilotName ?? t("unknownPilot"), date: departs })}</span>
          </span>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {/* The flight this report is about, as a picture: the aircraft, the leg, and the way to it. */}
          <Link
            href={`/admin/flights/${report.flightId}`}
            className="group border-border bg-surface shadow-card relative block overflow-hidden rounded-xl border"
          >
            <div className="relative aspect-[5/2] sm:aspect-[3/1]">
              <Image
                src={aircraftPhotoUrl(report.aircraftId, report.photoFileId) ?? aircraftPhoto(report.model)}
                unoptimized={Boolean(report.photoFileId)}
                alt=""
                fill
                sizes="(min-width: 1024px) 760px, 100vw"
                className="object-cover transition-transform duration-700 group-hover:scale-[1.02]"
                priority
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-5 text-white sm:p-6">
                <div className="min-w-0">
                  <p className="text-[13px] text-white/75">
                    {report.registration} · {report.model}
                  </p>
                  <p className="mt-2 flex items-center gap-3">
                    <span className="sr-only">
                      {report.fromAirport} → {report.toAirport}
                    </span>
                    <span aria-hidden>
                      <FlapCode code={report.fromAirport} tone="lime" size="lg" />
                    </span>
                    <span aria-hidden className="h-px w-8 bg-white/50 sm:w-14" />
                    <span aria-hidden>
                      <FlapCode code={report.toAirport} tone="lime" size="lg" />
                    </span>
                  </p>
                  <p className="tabular mt-0.5 text-[13px] text-white/75">
                    {time(report.departsAt)}
                    {report.arrivesAt ? ` → ${time(report.arrivesAt)}` : ""} ·{" "}
                    {formatHours(report.flightMinutes, viewer.locale)}
                  </p>
                </div>
                <span className="inline-flex h-9 items-center gap-1.5 rounded-md bg-white/15 px-3.5 text-[13px] font-medium backdrop-blur-md transition-colors group-hover:bg-white/25">
                  {t("openFlight")}
                  <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </div>
            </div>
          </Link>
          <Card className="p-0 sm:p-0">
            <div className="px-5 pt-5 sm:px-6 sm:pt-6">
              <CardTitle>{t("declared")}</CardTitle>
            </div>
            <dl className="divide-border grid grid-cols-2 sm:grid-cols-3 sm:divide-x">
              <div className="px-5 py-5 sm:px-6">
                <dt className="text-muted text-[13px]">{tp("flightTime")}</dt>
                <dd className="tabular mt-1.5 text-[26px] leading-8 font-normal tracking-[-0.01em]">
                  {formatHours(report.flightMinutes, viewer.locale)}
                </dd>
              </div>
              <div className="px-5 py-5 sm:px-6">
                <dt className="text-muted text-[13px]">{tp("fuelLitres")}</dt>
                <dd className="tabular mt-1.5 text-[26px] leading-8 font-normal tracking-[-0.01em]">
                  {report.fuelLitres != null ? format.number(report.fuelLitres) : "—"}
                </dd>
              </div>
              <div className="border-border col-span-2 border-t px-5 py-5 sm:col-span-1 sm:border-t-0 sm:px-6">
                <dt className="text-muted text-[13px]">{t("expensesLabel")}</dt>
                <dd className="mt-1.5 text-[26px] leading-8 font-normal tracking-[-0.01em]">
                  <Money cents={declaredCad} locale={viewer.locale} />
                  {pendingUsd ? (
                    <span className="text-muted tabular block text-[13px] leading-5">+ {money(pendingUsd, "USD")}</span>
                  ) : null}
                </dd>
              </div>
            </dl>
            {report.notes || report.reviewNote ? (
              <div className="border-border flex flex-col gap-3 border-t px-5 py-5 sm:px-6">
                {report.notes ? (
                  <p className="text-text text-sm leading-relaxed whitespace-pre-line">{report.notes}</p>
                ) : null}
                {report.reviewNote ? (
                  <p className="bg-warning/10 text-warning flex gap-2 rounded-lg px-3.5 py-2.5 text-sm">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>
                      <span className="font-medium">{t("lastNote")}</span> {report.reviewNote}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </Card>

          <Card className="p-0 sm:p-0">
            <div className="flex items-baseline justify-between gap-3 px-5 pt-5 pb-2 sm:px-6 sm:pt-6">
              <CardTitle>{t("expensesLabel")}</CardTitle>
              <span className="text-faint tabular text-[13px]">{expenses.length}</span>
            </div>
            {expenses.length === 0 ? (
              <p className="text-muted px-5 pb-6 text-sm sm:px-6">{t("noExpenses")}</p>
            ) : (
              <ul className="divide-border divide-y">
                {expenses.map((e) => (
                  <li key={e.id} className="flex items-center gap-4 px-5 py-3.5 sm:px-6">
                    {e.receiptFileId ? (
                      <a
                        href={`/files/${e.receiptFileId}?inline=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="border-border bg-surface-muted hover:border-faint flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border transition-colors"
                        aria-label={t("openReceipt", { category: tp(`categories.${e.category}`) })}
                      >
                        {e.receiptType?.startsWith("image/") ? (
                          // A signed, short-lived link: next/image can't optimise it.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/files/${e.receiptFileId}?inline=1`} alt="" className="size-full object-cover" />
                        ) : (
                          <FileText className="text-muted size-4" aria-hidden />
                        )}
                      </a>
                    ) : (
                      <span
                        className="border-border text-faint flex size-11 shrink-0 items-center justify-center rounded-lg border border-dashed"
                        title={t("noReceipt")}
                      >
                        <ReceiptText className="size-4" aria-hidden />
                        <span className="sr-only">{t("noReceipt")}</span>
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{tp(`categories.${e.category}`)}</p>
                      <p className="text-muted truncate text-[13px]">
                        {t(`payers.${e.paidBy}`)}
                        {e.note ? ` · ${e.note}` : ""}
                      </p>
                      {isIncluded(e) ? <p className="text-faint text-xs">{t("fuelIncluded")}</p> : null}
                    </div>
                    <span className="tabular shrink-0 text-right text-sm font-medium">
                      {money(e.amountCents, e.currency)}
                      {e.currency !== "CAD" && e.amountCadCents != null ? (
                        <span className="text-muted block text-xs font-normal">= {cad(e.amountCadCents)}</span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title={t("chargesTitle")} description={t("chargesBody")} />
            {charges && rate ? (
              <dl className="text-sm">
                {charges.lines.map((l) => (
                  <div key={l.part} className="border-border flex justify-between gap-4 border-b py-3">
                    <dt className="text-muted">
                      {tr(`parts.${l.part}`)}
                      <span className="text-faint tabular">
                        {" "}
                        · {cad(l.perHourCents)} {tr("perHourShort")}
                      </span>
                    </dt>
                    <dd className="tabular">{cad(l.cents)}</dd>
                  </div>
                ))}
                {includedFuel.length ? (
                  <div className="border-border flex justify-between gap-4 border-b py-3">
                    <dt className="text-muted">
                      {t("fuelIncluded")}
                      <span className="text-faint mt-0.5 block text-xs">{t("fuelIncludedBody")}</span>
                    </dt>
                    <dd className="text-faint shrink-0">{t("notBilled")}</dd>
                  </div>
                ) : null}
                <div className="border-border flex justify-between gap-4 border-b py-3">
                  <dt className="text-muted">{t("expensesAtCost")}</dt>
                  <dd className="tabular text-right">
                    {cad(billedCad)}
                    {billedUsdPending ? (
                      <span className="text-muted block text-xs">+ {money(billedUsdPending, "USD")}</span>
                    ) : null}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 pt-4">
                  <dt className="font-medium">{t("beforeTaxes")}</dt>
                  <dd className="text-2xl font-normal tracking-[-0.01em]">
                    <Money cents={charges.totalCents + billedCad} locale={viewer.locale} />
                  </dd>
                </div>
                {billedUsdPending ? <p className="text-muted pt-2 text-xs">{t("usdAtApproval")}</p> : null}
                {/* Before approving: what the invoice will come to with taxes, so the confirmation holds no surprise. */}
                {report.status === "submitted" && draft?.company && !billedUsdPending ? (
                  <>
                    <div className="text-muted flex justify-between gap-4 pt-3">
                      <dt>{ti("gstLine")}</dt>
                      <dd className="tabular">{draft.company.gstNumber ? cad(draft.gstCents) : ti("notCharged")}</dd>
                    </div>
                    <div className="text-muted flex justify-between gap-4 pt-1.5">
                      <dt>{ti("qstLine")}</dt>
                      <dd className="tabular">{draft.company.qstNumber ? cad(draft.qstCents) : ti("notCharged")}</dd>
                    </div>
                    <div className="flex justify-between gap-4 pt-1.5">
                      <dt>{ti("total")}</dt>
                      <dd className="tabular">{cad(draft.totalCents)}</dd>
                    </div>
                  </>
                ) : null}
              </dl>
            ) : (
              <p className="bg-warning/10 text-warning rounded-lg px-3.5 py-2.5 text-sm">
                {t("noRate")}{" "}
                <Link
                  href={`/admin/aircraft/${report.aircraftId}#rate`}
                  className="font-medium underline underline-offset-4"
                >
                  {t("setRate")}
                </Link>
              </p>
            )}
          </Card>
        </div>

        <aside className="flex flex-col gap-6 lg:sticky lg:top-24">
          <Card>
            <CardHeader title={t("decision")} />
            {report.status === "submitted" && can(viewer, "finance:write") ? (
              <ReviewForms
                approve={approveReportAction.bind(null, report.id)}
                sendBack={returnReportAction.bind(null, report.id)}
                shareId={report.shareId}
                needsUsdRate={hasUsd}
                hours={formatHours(report.flightMinutes, viewer.locale)}
                invoice={
                  issuable && draft?.company
                    ? { taxable: Boolean(draft.company.gstNumber || draft.company.qstNumber) }
                    : null
                }
                shares={shareOptions.map((s) => ({
                  id: s.id,
                  owner: s.ownerName,
                  label: `${s.ownerName} · ${pct(s.percentageBp)}`,
                }))}
              />
            ) : (
              <p className="text-muted text-sm leading-relaxed">
                {report.status === "approved"
                  ? report.usdCadRate
                    ? `${t("approvedFor", { owner: report.ownerName ?? "—" })} ${t("approvedRate", { rate: format.number(Number(report.usdCadRate), { maximumFractionDigits: 6 }) })}`
                    : t("approvedFor", { owner: report.ownerName ?? "—" })
                  : report.status === "returned"
                    ? t("returnedToPilot")
                    : t("readOnly")}
              </p>
            )}
          </Card>
          {report.invoiceId ? (
            // The step is done: say so, and make the next one (the invoice) the obvious click.
            <Card>
              <div className="flex items-start gap-3">
                <span className="bg-success/12 text-success flex size-9 shrink-0 items-center justify-center rounded-full">
                  <CircleCheck className="size-[18px]" strokeWidth={1.75} aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-medium">
                    {t("invoiceCreated", { number: report.invoiceNumber ?? "" })}
                  </p>
                  <p className="text-muted mt-0.5 text-sm">
                    {t("invoiceCreatedBody", {
                      owner: report.ownerName ?? "—",
                      amount: report.invoiceTotalCents != null ? cad(report.invoiceTotalCents) : "—",
                    })}
                  </p>
                </div>
              </div>
              <Button asChild className="mt-4 w-full">
                <Link href={`/admin/invoices/${report.invoiceId}`}>
                  <FileText aria-hidden />
                  {t("viewInvoice")}
                </Link>
              </Button>
            </Card>
          ) : report.status === "approved" ? (
            <Card>
              <CardHeader title={t("invoiceTitle")} />
              {draft ? (
                <InvoicePreview
                  draft={draft}
                  locale={viewer.locale}
                  issue={
                    draft.company && canIssueInvoicesFor(viewer, draft.company.id)
                      ? issueInvoiceAction.bind(null, report.id)
                      : null
                  }
                />
              ) : (
                <p className="bg-warning/10 text-warning rounded-lg px-3.5 py-2.5 text-sm">
                  {t("noCompany")}{" "}
                  <Link
                    href={`/admin/aircraft/${report.aircraftId}/edit`}
                    className="font-medium underline underline-offset-4"
                  >
                    {t("setCompany")}
                  </Link>
                </p>
              )}
            </Card>
          ) : null}
          <Card>
            <CardHeader title={t("details")} className="mb-2" />
            <dl className="divide-border divide-y text-sm">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">{t("aircraft")}</dt>
                <dd className="text-right font-medium">{report.registration}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">{t("cols.pilot")}</dt>
                <dd className="text-right">{report.pilotName ?? t("unknownPilot")}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">{t("cols.owner")}</dt>
                <dd className="text-right">{report.ownerName ?? t("noOwner")}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">{t("departure")}</dt>
                <dd className="tabular text-right">
                  {format.dateTime(report.departsAt, {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: OPERATOR_TIME_ZONE,
                  })}
                </dd>
              </div>
              <div className="flex justify-between gap-4 pt-2.5">
                <dt className="text-muted">{t("cols.status")}</dt>
                <dd>
                  <StatusBadge kind="report" status={report.status} />
                </dd>
              </div>
            </dl>
          </Card>
        </aside>
      </div>
    </>
  );
}
