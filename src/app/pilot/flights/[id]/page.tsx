import { ChevronLeft, CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ReportForm } from "@/components/pilot/report-form";
import { Badge } from "@/components/ui/badge";
import { requirePilot } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours, formatMoney } from "@/lib/format";
import { getFlightForReport } from "@/lib/services/flight-reports";
import { NotFoundError } from "@/lib/services/errors";
import { OPERATOR_TIME_ZONE } from "@/lib/time";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pilot"))("reportTitle") };
}

/** "2 h 15" from minutes, in the form the flight-time field reads back. */
const asTyped = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;

export default async function PilotFlightPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requirePilot();
  const { id } = await params;
  const t = await getTranslations("pilot");
  const format = await getFormatter();
  const locale = await getLocale();
  const data = await getFlightForReport(db, viewer, id).catch((err) => {
    if (err instanceof NotFoundError) notFound();
    throw err;
  });
  const { flight, report, expenses } = data;
  const editable =
    !report || report.status === "returned" || (report.status === "submitted" && report.pilotUserId === viewer.id);
  const when = format.dateTime(flight.departsAt, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: OPERATOR_TIME_ZONE,
  });

  const tone = report?.status === "approved" ? "success" : report?.status === "returned" ? "warning" : "accent";

  return (
    <>
      <Link
        href="/pilot"
        className="text-muted hover:text-text -ml-1 inline-flex h-9 items-center gap-1 pr-2 text-[13px] font-medium transition-colors"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <header className="mt-3 mb-6 sm:mb-8">
        <p className="text-muted flex flex-wrap items-center gap-2 text-[13px] font-medium">
          <span className="text-text">{flight.registration}</span>
          <span aria-hidden>·</span>
          <span>{flight.model}</span>
          {report ? <Badge tone={tone}>{t(`statuses.${report.status}`)}</Badge> : null}
        </p>
        <h1 className="mt-1.5 text-[28px] leading-9 font-normal tracking-[-0.015em]">
          {flight.fromAirport} → {flight.toAirport}
        </h1>
        <p className="text-muted mt-1 text-sm first-letter:uppercase">{when}</p>
      </header>

      {report?.status === "returned" && report.reviewNote ? (
        <p role="note" className="bg-warning/10 text-warning mb-6 flex gap-2 rounded-xl px-4 py-3 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <strong className="font-medium">{t("returnedNote")}</strong> {report.reviewNote}
          </span>
        </p>
      ) : null}

      {editable ? (
        <ReportForm
          flightId={flight.id}
          initial={{
            flightTime: report
              ? asTyped(report.flightMinutes)
              : flight.flightMinutes
                ? asTyped(flight.flightMinutes)
                : "",
            fuelLitres: report?.fuelLitres != null ? String(report.fuelLitres) : "",
            notes: report?.notes ?? "",
            expenses: expenses.map((e) => ({
              key: e.id,
              category: e.category,
              amount: (e.amountCents / 100).toFixed(2).replace(".", locale.startsWith("fr") ? "," : "."),
              currency: e.currency,
              paidBy: e.paidBy,
              receiptFileId: e.receiptFileId ?? "",
              note: e.note ?? "",
            })),
          }}
        />
      ) : (
        <div className="bg-surface border-border shadow-card overflow-hidden rounded-xl border">
          <div className="border-border grid grid-cols-2 border-b">
            <div className="px-5 py-4">
              <p className="text-muted text-[13px]">{t("form.flightTime")}</p>
              <p className="tabular mt-1 text-[26px] leading-8 font-normal">
                {formatHours(report!.flightMinutes, locale)}
              </p>
            </div>
            <div className="border-border border-l px-5 py-4">
              <p className="text-muted text-[13px]">{t("form.fuelLitres")}</p>
              <p className="tabular mt-1 text-[26px] leading-8 font-normal">
                {report!.fuelLitres != null ? format.number(report!.fuelLitres) : "—"}
              </p>
            </div>
          </div>
          {expenses.length ? (
            <dl className="divide-border divide-y text-sm">
              {expenses.map((e) => (
                <div key={e.id} className="flex justify-between gap-4 px-5 py-3">
                  <dt className="text-muted">{t(`form.categories.${e.category}`)}</dt>
                  <dd className="tabular font-medium">{formatMoney(e.amountCents, e.currency, locale)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      )}
    </>
  );
}
