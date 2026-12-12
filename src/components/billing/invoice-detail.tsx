import { Ban, CircleCheck, Download, Info, MessageCircle, Plane } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { formatHours, formatMoney, paymentInstructionsIn } from "@/lib/format";
import { ledgerLabel } from "@/lib/ledger-labels";
import { lang } from "@/lib/locale";
import type { getInvoiceDetail } from "@/lib/services/billing";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";

const TONE = { issued: "accent", partial: "warning", paid: "success", void: "neutral" } as const;
const RESERVES = new Set(["engine", "propeller", "airframe", "avionics"]);

/**
 * A generated invoice as the owner (or the team) reads it, after Mercury's
 * invoicing: the document itself as a clean sheet, each line explained in
 * plain words, and beside it (above it on a phone) the amount due, its state,
 * how to pay and what can be done with it.
 */
export async function InvoiceDetail({
  detail,
  locale,
  actions,
  side = "owner",
}: {
  detail: Awaited<ReturnType<typeof getInvoiceDetail>>;
  locale: string;
  /** The team's actions (record a payment, void), shown under the amount. */
  actions?: React.ReactNode;
  /** The owner gets "Question this invoice" and the link to what reserves are. */
  side?: "owner" | "staff";
}) {
  const t = await getTranslations("invoiceDetail");
  const ti = await getTranslations("invoices");
  const tr = await getTranslations("rates");
  const tp = await getTranslations("pilot.form");
  const format = await getFormatter();
  const { invoice, lines, report, payments, paidCents, balanceCents } = detail;
  const cad = (c: number) => formatMoney(c, invoice.currency, locale);
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "long" });
  const issuer = invoice.issuer;
  const voided = invoice.status === "void";
  const paid = invoice.status === "paid";
  const state = invoice.status === "issued" && paidCents > 0 ? "partial" : invoice.status;
  const overdue = invoice.status === "issued" && !!invoice.dueOn && invoice.dueOn < zonedDay(new Date());
  const instructions = paymentInstructionsIn(issuer, locale);
  const received = payments.filter((p) => !p.reversedOn);
  const hasReserves = lines.some((l) => l.kind === "hours" && RESERVES.has(l.part));

  /** What each line is, in plain words, under its name. */
  const explain = (l: (typeof lines)[number]) =>
    l.kind === "hours"
      ? RESERVES.has(l.part)
        ? t("explain.reserve")
        : l.part === "fuel"
          ? t("explain.fuel")
          : l.part === "pilot"
            ? t("explain.pilot")
            : null
      : l.kind === "included"
        ? report?.fuelReceiptCents
          ? t("explain.includedAmount", { amount: cad(report.fuelReceiptCents) })
          : t("explain.included")
        : t("explain.expense");

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
      {/* The summary: first on a phone, beside the sheet on a desktop. */}
      <aside aria-label={t("summary")} className="flex flex-col gap-4 lg:sticky lg:top-24 lg:order-last">
        <section className="bg-surface border-border shadow-card rounded-xl border p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={TONE[state]}>{ti(`statuses.${state}`)}</Badge>
            {overdue ? <Badge tone="danger">{ti("overdue")}</Badge> : null}
          </div>
          <p className="text-muted mt-4 text-[13px] font-medium">
            {invoice.status === "issued" ? t("amountDue") : t("total")}
          </p>
          <p className={cn("mt-1 text-[32px] leading-10 tracking-[-0.02em]", voided && "text-muted line-through")}>
            <Money
              cents={invoice.status === "issued" ? balanceCents : invoice.totalCents}
              currency={invoice.currency}
              locale={locale}
            />
          </p>
          {state === "partial" ? (
            <p className="text-muted tabular mt-1 text-[13px]">
              {ti("paidOfTotal", { paid: cad(paidCents), total: cad(invoice.totalCents) })}
            </p>
          ) : null}
          <dl className="border-border mt-4 flex flex-col gap-2 border-t pt-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("date")}</dt>
              <dd className="text-right">{day(invoice.issuedOn)}</dd>
            </div>
            {invoice.dueOn && invoice.status === "issued" ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted">{t("due")}</dt>
                <dd className={cn("text-right", overdue && "text-danger font-medium")}>{day(invoice.dueOn)}</dd>
              </div>
            ) : null}
            {received.map((p) => (
              <div key={p.id} className="flex justify-between gap-4">
                <dt className="text-muted">{t("paymentOn", { date: day(p.occurredOn) })}</dt>
                <dd className="tabular text-right">{cad(p.amountCents)}</dd>
              </div>
            ))}
            {paid && !received.length && invoice.paidOn ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted">{ti("statuses.paid")}</dt>
                <dd className="text-right">{day(invoice.paidOn)}</dd>
              </div>
            ) : null}
          </dl>
          <div className="mt-5 flex flex-col gap-2">
            {actions ? <div className="[&>div]:justify-center">{actions}</div> : null}
            {side === "owner" && !voided ? (
              <Button asChild variant="secondary" className="w-full">
                <Link href={`/messages?invoice=${invoice.id}` as Route}>
                  <MessageCircle aria-hidden />
                  {t("question")}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" className="w-full">
              <a href={`/invoices/${invoice.id}/pdf`}>
                <Download aria-hidden />
                {t("downloadPdf")}
              </a>
            </Button>
          </div>
        </section>
        {voided ? (
          <div role="note" className="bg-danger/8 text-danger flex items-start gap-2.5 rounded-xl px-4 py-3.5 text-sm">
            <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              <span className="font-medium">
                {invoice.voidedOn ? t("voidBanner", { date: day(invoice.voidedOn) }) : t("voidBannerNoDate")}
              </span>
              {invoice.voidReason ? <span className="text-text"> · {invoice.voidReason}</span> : null}
            </p>
          </div>
        ) : paid ? (
          <div role="note" className="bg-success/8 flex items-start gap-2.5 rounded-xl px-4 py-3.5 text-sm">
            <CircleCheck className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
            <p>{invoice.paidOn ? t("paidThanks", { date: day(invoice.paidOn) }) : t("paidThanksNoDate")}</p>
          </div>
        ) : (
          // How to pay: the amount, by when, the reference to quote, then the company's own instructions.
          <section
            aria-labelledby="how-to-pay"
            className="bg-surface-sunken border-border rounded-xl border p-4 text-sm"
          >
            <h2 id="how-to-pay" className="font-medium">
              {t("howToPayTitle")}
            </h2>
            <dl className="mt-3 flex flex-col gap-2">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">{t("amountDue")}</dt>
                <dd className="tabular font-medium">{cad(balanceCents)}</dd>
              </div>
              {invoice.dueOn ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">{t("payBy")}</dt>
                  <dd className={cn("text-right", overdue && "text-danger font-medium")}>{day(invoice.dueOn)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4">
                <dt className="text-muted">{t("referenceToUse")}</dt>
                <dd className="tabular font-medium">{invoice.number}</dd>
              </div>
            </dl>
            {instructions ? (
              <p className="border-border mt-3 border-t pt-3 leading-relaxed whitespace-pre-line">{instructions}</p>
            ) : null}
            <p className="text-muted mt-2 text-[13px] leading-relaxed">{t("referenceHint")}</p>
          </section>
        )}
      </aside>

      {/* The document, as a clean sheet. */}
      <article
        aria-label={t("lines")}
        className="bg-surface border-border shadow-card min-w-0 rounded-xl border px-5 py-6 sm:px-10 sm:py-10"
      >
        <header className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-muted text-[13px]">{t("from")}</p>
            <p className="mt-1 font-medium">{issuer?.legalName}</p>
            {issuer?.address ? (
              <p className="text-muted mt-1 text-sm leading-relaxed whitespace-pre-line">{issuer.address}</p>
            ) : null}
          </div>
          <div className="sm:text-right">
            <p className="text-muted text-[13px]">{t("pdfTitle")}</p>
            <p className="mt-1 text-xl tracking-[-0.01em]">{invoice.number}</p>
          </div>
        </header>

        <dl className="border-border mt-8 grid grid-cols-1 gap-5 border-t pt-6 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-muted text-[13px]">{t("to")}</dt>
            <dd className="mt-1 font-medium">{detail.ownerName}</dd>
            <dd className="text-muted">
              {detail.registration} · {detail.model}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted text-[13px]">{t("date")}</dt>
            <dd className="mt-1">{day(invoice.issuedOn)}</dd>
            {invoice.dueOn ? <dd className="text-muted">{t("dueOn", { date: day(invoice.dueOn) })}</dd> : null}
          </div>
          {report ? (
            <div className="min-w-0">
              <dt className="text-muted text-[13px]">{t("flight")}</dt>
              <dd className="mt-1">
                <Link
                  href={
                    (side === "owner" ? `/flights/${report.flightId}` : `/admin/flights/${report.flightId}`) as Route
                  }
                  className="decoration-border hover:decoration-text inline-flex items-center gap-1.5 underline underline-offset-4"
                >
                  <Plane className="text-muted size-3.5 shrink-0" aria-hidden />
                  {report.fromAirport} → {report.toAirport}
                </Link>
              </dd>
              <dd className="text-muted">
                {format.dateTime(report.departsAt, { dateStyle: "medium", timeZone: OPERATOR_TIME_ZONE })} ·{" "}
                {formatHours(report.flightMinutes, locale)}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="mt-8">
          <div className="border-border text-muted flex justify-between gap-4 border-b pb-2 text-[12.5px] font-medium">
            <span>{t("description")}</span>
            <span>{t("amount")}</span>
          </div>
          <ul className="divide-border divide-y">
            {lines.map((l) => {
              const why = explain(l);
              return (
                <li key={l.id} className="flex items-baseline justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm">
                      {l.kind === "hours"
                        ? tr(`parts.${l.part}`)
                        : l.kind === "included"
                          ? t("fuelBought")
                          : (ledgerLabel(`expense.${l.part}`, lang(locale)) ?? tp(`categories.${l.part}`))}
                    </p>
                    {l.kind === "hours" && l.minutes != null && l.unitCents != null ? (
                      <p className="text-muted tabular mt-0.5 text-[13px]">
                        {formatHours(l.minutes, locale)} × {cad(l.unitCents)} {tr("perHourShort")}
                      </p>
                    ) : l.kind === "expense" && l.description ? (
                      <p className="text-muted mt-0.5 text-[13px]">{l.description}</p>
                    ) : null}
                    {why ? <p className="text-faint mt-0.5 max-w-md text-[12.5px] leading-snug">{why}</p> : null}
                  </div>
                  <span
                    className={
                      l.kind === "included"
                        ? "text-muted shrink-0 text-[13px]"
                        : "tabular shrink-0 text-sm whitespace-nowrap"
                    }
                  >
                    {l.kind === "included" ? t("included") : cad(l.amountCents)}
                  </span>
                </li>
              );
            })}
          </ul>
          {hasReserves && side === "owner" ? (
            <p className="text-muted border-border flex items-start gap-2 border-t pt-3 text-[13px] leading-relaxed">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                {t("reservesNote")}{" "}
                <Link href="/finances#reserves-title" className="text-text underline underline-offset-4">
                  {t("reservesLink")}
                </Link>
              </span>
            </p>
          ) : null}
        </div>

        <dl className="border-border mt-2 ml-auto flex w-full flex-col gap-2 border-t pt-4 text-sm sm:max-w-80">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t("subtotal")}</dt>
            <dd className="tabular">{cad(invoice.subtotalCents ?? invoice.totalCents)}</dd>
          </div>
          {invoice.gstCents ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("gstLine")}</dt>
              <dd className="tabular">{cad(invoice.gstCents)}</dd>
            </div>
          ) : null}
          {invoice.qstCents ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("qstLine")}</dt>
              <dd className="tabular">{cad(invoice.qstCents)}</dd>
            </div>
          ) : null}
          {invoice.zeroRated ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("zeroRatedLine")}</dt>
              <dd className="tabular">{cad(0)}</dd>
            </div>
          ) : null}
          <div className="border-border mt-1 flex justify-between gap-4 border-t pt-3 text-base">
            <dt className="font-medium">{t("total")}</dt>
            <dd className="tabular font-medium">{cad(invoice.totalCents)}</dd>
          </div>
          {paidCents > 0 && !voided ? (
            <>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">{t("paidSoFar")}</dt>
                <dd className="tabular">−{cad(paidCents)}</dd>
              </div>
              <div className="flex justify-between gap-4 font-medium">
                <dt>{t("balance")}</dt>
                <dd className="tabular">{cad(balanceCents)}</dd>
              </div>
            </>
          ) : null}
        </dl>

        <p className="text-muted border-border mt-10 border-t pt-4 text-[12.5px] leading-relaxed">
          {issuer?.gstNumber ? `${t("gst")} ${issuer.gstNumber}` : t("notRegistered")}
          {issuer?.qstNumber ? ` · ${t("qst")} ${issuer.qstNumber}` : ""}
        </p>
      </article>
    </div>
  );
}
