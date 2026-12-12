import { ChevronRight, CircleAlert, Plane, PlaneLanding } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { requirePilot } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours } from "@/lib/format";
import { listPilotFlights } from "@/lib/services/flight-reports";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pilot"))("title") };
}

/** Reports sent back to fix first, then landed flights to report (latest first), then the reports already sent. */
export default async function PilotHome() {
  const viewer = await requirePilot();
  const t = await getTranslations("pilot");
  const format = await getFormatter();
  const locale = await getLocale();
  const { toFix, toReport, mine } = await listPilotFlights(db, viewer);

  const day = (d: Date) =>
    format.dateTime(d, { weekday: "short", day: "numeric", month: "short", timeZone: OPERATOR_TIME_ZONE });
  const time = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: OPERATOR_TIME_ZONE });

  // Only the first card's action is the page's accent primary (UI-05); the rest are pebbles.
  const firstId = toFix[0]?.id ?? toReport[0]?.id;

  /** One flight as a travel itinerary: the two airports large with the path between, then the action. */
  const itinerary = (
    f: { id: string; fromAirport: string; toAirport: string; registration: string; departsAt: Date },
    action: string,
    note?: React.ReactNode,
  ) => (
    <li key={f.id}>
      <Link
        href={`/pilot/flights/${f.id}`}
        className={cn(
          "group bg-surface shadow-card block rounded-xl border p-4 transition-colors sm:p-5",
          note ? "border-warning/40 hover:border-warning" : "border-border hover:border-faint",
        )}
      >
        <span className="sr-only">
          {f.fromAirport} → {f.toAirport}
        </span>
        <span aria-hidden className="text-muted flex items-center justify-between gap-3 text-[13px]">
          <span className="first-letter:uppercase">{day(f.departsAt)}</span>
          <span className="bg-surface-muted text-text rounded-md px-2 py-0.5 text-xs font-medium">
            {f.registration}
          </span>
        </span>
        <span aria-hidden className="mt-3 flex items-center gap-3">
          <span className="flex flex-col">
            <span className="text-[26px] leading-8 font-normal tracking-[-0.01em]">{f.fromAirport}</span>
            <span className="text-muted tabular text-[13px]">{time(f.departsAt)}</span>
          </span>
          <span className="text-faint mb-5 flex flex-1 items-center gap-2">
            <span className="border-border h-px flex-1 border-t border-dashed" />
            <Plane className="size-4 shrink-0" strokeWidth={1.75} />
            <span className="border-border h-px flex-1 border-t border-dashed" />
          </span>
          <span className="flex flex-col items-end">
            <span className="text-[26px] leading-8 font-normal tracking-[-0.01em]">{f.toAirport}</span>
            <span className="text-muted text-[13px]">&nbsp;</span>
          </span>
        </span>
        {note ? (
          <span className="bg-warning/10 text-warning mt-4 flex items-start gap-2 rounded-lg px-3 py-2 text-[13px]">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{note}</span>
          </span>
        ) : null}
        <span className="border-border mt-4 flex items-center justify-between border-t pt-3">
          <span className="text-muted text-[13px]">{t("reportDue")}</span>
          <span
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-full pr-3 pl-4 text-[13px] transition-[filter,background-color]",
              f.id === firstId
                ? "accent-fill font-semibold group-hover:brightness-105"
                : "pebble group-hover:bg-surface-muted font-medium",
            )}
          >
            {action}
            <ChevronRight className="size-4" aria-hidden />
          </span>
        </span>
      </Link>
    </li>
  );

  const heading = (id: string, title: string, count?: number) => (
    <h2 id={id} className="flex items-baseline gap-2 text-[15px] font-medium">
      {title}
      {count != null ? <span className="text-faint tabular text-[13px] font-normal">{count}</span> : null}
    </h2>
  );

  return (
    <>
      <PageHeader
        eyebrow={t("hello", { name: viewer.name.split(" ")[0] ?? "" })}
        title={t("title")}
        description={t("body")}
      />

      {toFix.length ? (
        <section aria-labelledby="to-fix" className="mb-10 flex flex-col gap-3">
          {heading("to-fix", t("toFixTitle"), toFix.length)}
          <ul className="flex flex-col gap-3">
            {toFix.map((f) =>
              itinerary(
                f,
                t("fix"),
                <>
                  <span className="font-medium">{t("returnedNote")}</span> {f.reviewNote}
                </>,
              ),
            )}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="to-report" className="flex flex-col gap-3">
        {heading("to-report", t("toReport"), toReport.length)}
        {toReport.length === 0 ? (
          <EmptyState icon={PlaneLanding} title={t("nothingToReport")} body={t("nothingToReportBody")} />
        ) : (
          <ul className="flex flex-col gap-3">{toReport.map((f) => itinerary(f, t("report")))}</ul>
        )}
      </section>

      {mine.length ? (
        <section aria-labelledby="sent" className="mt-10 flex flex-col gap-3">
          {heading("sent", t("sent"), mine.length)}
          <ul className="bg-surface border-border shadow-card divide-border divide-y overflow-hidden rounded-xl border">
            {mine.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/pilot/flights/${r.flightId}`}
                  className="hover:bg-surface-sunken flex items-center gap-3 px-4 py-3 transition-colors sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {r.fromAirport} → {r.toAirport}
                    </p>
                    <p className="text-muted truncate text-[13px] first-letter:uppercase">
                      {day(r.departsAt)} · {r.registration}
                    </p>
                  </div>
                  <span className="tabular text-muted shrink-0 text-[13px]">
                    {formatHours(r.flightMinutes, locale)}
                  </span>
                  <StatusBadge kind="report" status={r.status} className="shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
