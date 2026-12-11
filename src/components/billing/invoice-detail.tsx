import { Ban, Download, Plane } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { formatHours, formatMoney } from "@/lib/format";
import type { getInvoiceDetail } from "@/lib/services/billing";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";

const TONE = { issued: "accent", paid: "success", void: "neutral" } as const;

/**
 * A generated invoice as the owner (or the team) reads it, after Mercury's
 * invoicing: the document itself as a clean sheet, and beside it (above it on
 * a phone) the amount, its state, the dates and what can be done with it.
 */
export async function InvoiceDetail({
  detail,
  locale,
  actions,
}: {
  detail: Awaited<ReturnType<typeof getInvoiceDetail>>;
  locale: string;
  /** The team's actions (mark paid, void), shown under the amount. */
  actions?: React.ReactNode;
}) {
  const t = await getTranslations("invoiceDetail");
  const ti = await getTranslations("invoices");
  const tr = await getTranslations("rates");
  const tp = await getTranslations("pilot.form");
  const format = await getFormatter();
  const { invoice, lines, report } = detail;
  const cad = (c: number) => formatMoney(c, invoice.currency, locale);
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "long" });
  const issuer = invoice.issuer;
  const voided = invoice.status === "void";
  const overdue = invoice.status === "issued" && !!invoice.dueOn && invoice.dueOn < zonedDay(new Date());

  const facts: { label: string; value: string }[] = [
    { label: t("date"), value: day(invoice.issuedOn) },
    ...(invoice.dueOn && invoice.status === "issued" ? [{ label: t("due"), value: day(invoice.dueOn) }] : []),
    ...(invoice.status === "paid" && invoice.paidOn
      ? [
          {
            label: ti("statuses.paid"),
            value: `${day(invoice.paidOn)}${invoice.paymentReference ? ` (${invoice.paymentReference})` : ""}`,
          },
        ]
      : []),
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6">
      {/* The summary: first on a phone, beside the sheet on a desktop. */}
      <aside aria-label={t("summary")} className="flex flex-col gap-4 lg:sticky lg:top-24 lg:order-last">
        <section className="bg-surface border-border shadow-card rounded-xl border p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={TONE[invoice.status]}>{ti(`statuses.${invoice.status}`)}</Badge>
            {overdue ? <Badge tone="danger">{ti("overdue")}</Badge> : null}
          </div>
          <p className="text-muted mt-4 text-[13px] font-medium">{t("total")}</p>
          <p className={cn("mt-1 text-[32px] leading-10 tracking-[-0.02em]", voided && "text-muted line-through")}>
            <Money cents={invoice.totalCents} currency={invoice.currency} locale={locale} />
          </p>
          <dl className="border-border mt-4 flex flex-col gap-2 border-t pt-4 text-sm">
            {facts.map((f) => (
              <div key={f.label} className="flex justify-between gap-4">
                <dt className="text-muted">{f.label}</dt>
                <dd className="text-right">{f.value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 flex flex-col gap-2">
            <Button asChild variant="outline" className="w-full">
              <a href={`/invoices/${invoice.id}/pdf`}>
                <Download aria-hidden />
                {t("downloadPdf")}
              </a>
            </Button>
            {actions ? <div className="[&>div]:justify-center">{actions}</div> : null}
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
        ) : null}
        {/* A voided invoice isn't to be paid: no payment instructions. */}
        {issuer?.paymentInstructions && !voided ? (
          <section className="bg-surface-sunken border-border rounded-xl border p-4 text-sm">
            <p className="font-medium">{t("howToPay")}</p>
            <p className="text-muted mt-1 leading-relaxed whitespace-pre-line">{issuer.paymentInstructions}</p>
          </section>
        ) : null}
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
              <dd className="mt-1 flex items-center gap-1.5">
                <Plane className="text-muted size-3.5 shrink-0" aria-hidden />
                {report.fromAirport} → {report.toAirport}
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
            {lines.map((l) => (
              <li key={l.id} className="flex items-baseline justify-between gap-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm">
                    {l.kind === "hours"
                      ? tr(`parts.${l.part}`)
                      : l.kind === "included"
                        ? t("fuelIncluded")
                        : tp(`categories.${l.part}`)}
                    {l.kind === "expense" ? <span className="text-muted"> · {t("atCost")}</span> : null}
                  </p>
                  {l.kind === "hours" && l.minutes != null && l.unitCents != null ? (
                    <p className="text-muted tabular mt-0.5 text-[13px]">
                      {formatHours(l.minutes, locale)} × {cad(l.unitCents)} {tr("perHourShort")}
                    </p>
                  ) : l.description ? (
                    <p className="text-muted mt-0.5 text-[13px]">{l.description}</p>
                  ) : null}
                </div>
                <span
                  className={
                    l.kind === "included"
                      ? "text-muted shrink-0 text-[13px]"
                      : "tabular shrink-0 text-sm whitespace-nowrap"
                  }
                >
                  {l.kind === "included" ? t("notBilled") : cad(l.amountCents)}
                </span>
              </li>
            ))}
          </ul>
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
        </dl>

        <p className="text-muted border-border mt-10 border-t pt-4 text-[12.5px] leading-relaxed">
          {issuer?.gstNumber ? `${t("gst")} ${issuer.gstNumber}` : t("notRegistered")}
          {issuer?.qstNumber ? ` · ${t("qst")} ${issuer.qstNumber}` : ""}
        </p>
      </article>
    </div>
  );
}
