import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { RequestDay } from "@/components/flights/request-day";
import { dayStart, monthDays, shiftMonth, type Day, type DayStatus, type Period } from "@/lib/availability-days";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { DAY_BAR, DAY_DOT } from "./day-status";

type Cell = { day: Day; past: boolean } | null;
type Taken = Exclude<DayStatus, "free">;

// A partly booked day's block is outlined, dashed, in its hue: free around it.
const PARTIAL_BORDER: Record<Taken, string> = {
  mine: "sm:border-accent/60",
  booked: "sm:border-muted/60",
  maintenance: "sm:border-warning/60",
};

// The words on a bar stay in the text colour (AA on every tint); the bar carries the hue.
const LABEL: Record<Taken, string> = { mine: "text-text", booked: "text-text", maintenance: "text-text" };

/**
 * A month of the aircraft's days, as a calm calendar: hairlines between the
 * weeks, the taken days drawn as soft tinted bars that run on from one day to
 * the next, free days left open (an owner taps one to ask for a flight). The
 * taken periods are listed beside it, or under it in a narrow card: the list
 * is what a screen reader and a narrow phone rely on; the grid is the glance.
 */
export async function AvailabilityCalendar({
  month,
  periods,
  hrefFor,
  periodAction,
  requestable = false,
  staff = false,
}: {
  month: string;
  periods: Period[];
  hrefFor: (month: string) => string;
  /** Owners: a tap on a free day opens "Demander un vol" with that date. */
  requestable?: boolean;
  /** The team's view: no « Votre vol », just « Vol ». */
  staff?: boolean;
  /** Extra control per period, e.g. removing a manual block. */
  periodAction?: (p: Period) => ReactNode;
}) {
  const t = await getTranslations("availability");
  const format = await getFormatter();
  const days = monthDays(month, periods);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const title = format.dateTime(new Date(Date.UTC(y, m - 1, 15)), { month: "long", year: "numeric", timeZone: "UTC" });
  // Monday-first grid: blank cells before the 1st and after the last day.
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    format.dateTime(new Date(Date.UTC(2024, 0, 1 + i)), { weekday: "short", timeZone: "UTC" }).replace(".", ""),
  );
  const today = zonedDay(new Date());
  const cells: Cell[] = [
    ...Array.from({ length: lead }, () => null),
    ...days.map((d) => ({ day: d, past: d.day < today })),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  // What's still ahead matters; a month already under way lists only what hasn't ended.
  const underWay = month <= today.slice(0, 7);
  const listed = underWay ? periods.filter((p) => zonedDay(p.endsAt) >= today) : periods;
  const range = (p: Period) =>
    `${format.dateTime(p.startsAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} – ${format.dateTime(p.endsAt, zonedDay(p.startsAt) === zonedDay(p.endsAt) ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`;
  const describe = (p: Period) => {
    if (p.kind === "maintenance") return p.label ? `${t("legend.maintenance")} · ${p.label}` : t("legend.maintenance");
    if (p.kind === "booked") return [t("legend.booked"), p.ownerName].filter(Boolean).join(" · ");
    return [p.mine ? t(staff ? "legend.flight" : "yourFlight") : null, p.label, p.ownerName]
      .filter(Boolean)
      .join(" · ");
  };
  const statusOfPeriod = (p: Period): Taken => (p.kind === "maintenance" ? "maintenance" : p.mine ? "mine" : "booked");
  // The words on a bar: whose it is when we may say, else what it is.
  const barLabel = (d: Day) => {
    const s = d.status as Taken;
    const p = d.periods.find((x) => statusOfPeriod(x) === s);
    if (s === "maintenance") return t("legend.maintenance");
    if (s === "booked") return p?.ownerName ?? t("legend.booked");
    return staff ? (p?.ownerName ?? t("legend.flight")) : t("yourFlight");
  };
  // A past day keeps no bar: what's done is in the list (and the flight history). A day taken for
  // only a few hours gets its own short bar with the hours, never one that runs on.
  const shown = (c: Cell): Taken | null =>
    c && !c.past && c.day.status !== "free" && !c.day.partial ? (c.day.status as Taken) : null;
  const hm = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: OPERATOR_TIME_ZONE });
  /** « 8:30–10:30 » for the part of the day that's taken (the first booking, « +1 » for more). */
  const hours = (d: Day) => {
    const start = dayStart(d.day);
    const end = new Date(start.getTime() + 86_400_000);
    const [p, ...more] = d.periods;
    if (!p) return null;
    const a = p.startsAt < start ? start : p.startsAt;
    const b = p.endsAt > end ? end : p.endsAt;
    return { from: `${hm(a)}–`, to: `${hm(b)}${more.length ? ` +${more.length}` : ""}` };
  };

  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-8 @4xl:grid-cols-[minmax(0,1fr)_300px] @4xl:gap-0">
        <div className="min-w-0 @4xl:pr-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-xl leading-7 font-normal tracking-[-0.01em] first-letter:uppercase">{title}</h2>
            <div className="flex gap-1.5">
              <Link
                href={hrefFor(shiftMonth(month, -1)) as Route}
                className="border-border bg-surface hover:bg-surface-sunken shadow-card inline-flex size-8 items-center justify-center rounded-full border transition-colors"
                aria-label={t("previousMonth")}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Link>
              <Link
                href={hrefFor(shiftMonth(month, 1)) as Route}
                className="border-border bg-surface hover:bg-surface-sunken shadow-card inline-flex size-8 items-center justify-center rounded-full border transition-colors"
                aria-label={t("nextMonth")}
              >
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-7" aria-hidden>
            {weekdays.map((w, i) => (
              <span
                key={i}
                className="text-muted pb-2 text-center text-xs first-letter:uppercase sm:pl-2.5 sm:text-left"
              >
                {w}
              </span>
            ))}
          </div>
          <div className="border-border border-b">
            {weeks.map((week, wi) => (
              <div key={wi} className="border-border grid grid-cols-7 border-t">
                {week.map((c, i) => {
                  if (!c) return <span key={`blank-${wi}-${i}`} aria-hidden className="h-14 sm:h-[76px]" />;
                  const d = c.day;
                  const status = shown(c);
                  const startsRun = status && shown(week[i - 1] ?? null) !== status;
                  const endsRun = status && shown(week[i + 1] ?? null) !== status;
                  let runLength = 1;
                  if (startsRun) while (shown(week[i + runLength] ?? null) === status) runLength++;
                  const n = Number(d.day.slice(8));
                  const isToday = d.day === today;
                  const partial = !c.past && d.partial ? (d.status as Taken) : null;
                  const inner = (
                    <>
                      <span
                        className={cn(
                          "tabular mt-1.5 flex size-6 items-center justify-center rounded-full text-[13px] sm:mt-2 sm:ml-1.5",
                          isToday ? "bg-text text-background font-medium" : c.past ? "text-muted" : "text-text",
                        )}
                      >
                        {n}
                      </span>
                      {status ? (
                        <span
                          className={cn(
                            "absolute bottom-2 left-0 h-1.5 sm:bottom-2.5 sm:h-6",
                            DAY_BAR[status],
                            startsRun ? "left-1 rounded-l-md sm:left-1.5" : "",
                            endsRun ? "right-1 rounded-r-md sm:right-1.5" : "right-0",
                          )}
                        />
                      ) : null}
                      {partial ? (
                        // Partly booked: a short bar (a soft block with the hours from `sm`), free either side.
                        <span
                          className={cn(
                            "absolute bottom-2 left-1/2 h-1.5 w-4 -translate-x-1/2 rounded-full sm:right-1.5 sm:bottom-2 sm:left-1.5 sm:h-auto sm:w-auto sm:translate-x-0 sm:rounded-md sm:border sm:border-dashed",
                            DAY_BAR[partial],
                            PARTIAL_BORDER[partial],
                          )}
                        >
                          {/* The hours on two lines (start, end), so neither is ever cut off. */}
                          <span className="tabular text-text hidden px-1.5 py-0.5 text-[11px] leading-[13px] font-medium sm:block">
                            <span className="block truncate">{hours(d)?.from}</span>
                            <span className="block truncate">{hours(d)?.to}</span>
                          </span>
                        </span>
                      ) : null}
                      {status && startsRun ? (
                        // The label runs along the whole bar, not just its first day.
                        <span
                          className={cn(
                            "pointer-events-none absolute bottom-2.5 left-1.5 z-10 hidden h-6 truncate px-2 text-xs leading-6 font-medium sm:block",
                            LABEL[status],
                          )}
                          style={{ width: `calc(${runLength * 100}% - 12px)` }}
                        >
                          {barLabel(d)}
                        </span>
                      ) : null}
                    </>
                  );
                  const cell = "relative flex h-14 flex-col items-center text-left sm:h-[76px] sm:items-start";
                  return requestable && (d.status === "free" || d.partial) && !c.past ? (
                    <RequestDay
                      key={d.day}
                      day={d.day}
                      className={cn(
                        cell,
                        "hover:bg-surface-sunken focus-visible:bg-surface-sunken cursor-pointer rounded-lg transition-colors",
                      )}
                      label={
                        d.partial
                          ? t("requestOnPartly", {
                              date: format.dateTime(new Date(`${d.day}T12:00:00`), { day: "numeric", month: "long" }),
                              hours: `${hours(d)?.from ?? ""}${hours(d)?.to ?? ""}`,
                            })
                          : t("requestOn", {
                              date: format.dateTime(new Date(`${d.day}T12:00:00`), { day: "numeric", month: "long" }),
                            })
                      }
                    >
                      {inner}
                    </RequestDay>
                  ) : (
                    <span key={d.day} aria-hidden data-status={d.status} className={cell}>
                      {inner}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>

          <ul className="text-muted mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs" aria-label={t("legendLabel")}>
            <li className="inline-flex items-center gap-2">
              <span className="border-border size-3 rounded-[4px] border" aria-hidden />
              {t("legend.free")}
            </li>
            <li className="inline-flex items-center gap-2">
              <span className="border-muted/60 h-2.5 w-3.5 rounded-[3px] border border-dashed" aria-hidden />
              {t("legend.partly")}
            </li>
            {(["mine", "booked", "maintenance"] as const).map((s) => (
              <li key={s} className="inline-flex items-center gap-2">
                <span className={cn("h-2 w-3.5 rounded-full", DAY_DOT[s])} aria-hidden />
                {t(`legend.${staff && s === "mine" ? "flight" : s}`)}
              </li>
            ))}
          </ul>
        </div>

        <section
          aria-labelledby="taken-periods"
          className="border-border min-w-0 border-t pt-6 @4xl:border-t-0 @4xl:border-l @4xl:pt-0 @4xl:pl-6"
        >
          <h3 id="taken-periods" className="mb-3 text-[15px] leading-6 font-medium">
            {underWay ? t("upcomingTitle") : t("takenTitle")}
          </h3>
          {listed.length === 0 ? (
            <p className="text-muted text-sm">{underWay ? t("allFreeRest") : t("allFree")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {listed.map((p, i) => (
                <li key={i} className="border-border flex items-stretch gap-3 rounded-lg border px-3 py-2.5 text-sm">
                  <span className={cn("w-1 shrink-0 rounded-full", DAY_DOT[statusOfPeriod(p)])} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="tabular font-medium">{range(p)}</p>
                    <p className="text-muted text-[13px]">{describe(p)}</p>
                  </div>
                  {periodAction ? <div className="flex shrink-0 items-center">{periodAction(p)}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
