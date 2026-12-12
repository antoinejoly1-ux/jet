"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { LiveDot } from "@/components/ui/live-dot";
import type { FlightDisplayStatus } from "@/lib/flight-status";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { cn } from "@/lib/utils";

export type TimelineFlight = {
  id: string;
  aircraftId: string;
  registration: string;
  from: string;
  to: string;
  /** Epoch milliseconds. */
  departs: number;
  lands: number;
  shown: FlightDisplayStatus;
  ownerName: string | null;
};

export type TimelineLane = { id: string; registration: string; model: string | null };

const LABEL_W = 116;
const LANE_H = 52;
const MIN_DAY_W = 880;

const BAR: Record<FlightDisplayStatus, string> = {
  in_flight: "border-live/60 bg-live/15 text-text",
  scheduled: "border-accent/50 bg-accent-soft text-text",
  to_close: "border-warning/60 bg-warning/12 text-text",
  completed: "border-border bg-surface-muted text-muted",
  cancelled: "border-border border-dashed bg-transparent text-faint line-through",
};

/**
 * A day as an unrolled clock: one lane per aircraft, midnight to midnight, each
 * flight a bar from take-off to landing. The strip runs over several days; the
 * arrows (or a drag, or a swipe) move from one midnight to the next.
 */
export function FlightTimeline({
  flights,
  lanes,
  dayStarts,
  todayIndex,
  now,
}: {
  flights: TimelineFlight[];
  lanes: TimelineLane[];
  /** Each day's midnight in Québec time, plus the midnight that ends the last day (epoch ms). */
  dayStarts: number[];
  todayIndex: number;
  now: number;
}) {
  const t = useTranslations("timeline");
  const tf = useTranslations("flights.statuses");
  const format = useFormatter();
  const scroller = useRef<HTMLDivElement>(null);
  const [dayW, setDayW] = useState(MIN_DAY_W);
  const [day, setDay] = useState(todayIndex);
  const days = dayStarts.length - 1;

  // A day fills the visible track on a wide screen; a phone scrolls within it.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setDayW(Math.max(MIN_DAY_W, el.clientWidth - LABEL_W));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Open on today's midnight, and stay on the same day when the width changes.
  // A phone, which sees a few hours at a time, opens on the present moment instead.
  const dayRef = useRef(todayIndex);
  const opened = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const view = el.clientWidth - LABEL_W;
    let left = dayRef.current * dayW;
    if (!opened.current && view < dayW) {
      const a = dayStarts[todayIndex]!;
      const b = dayStarts[todayIndex + 1]!;
      const nowX = ((Math.min(Math.max(now, a), b) - a) / (b - a)) * dayW;
      left += Math.max(0, nowX - view / 3);
    }
    opened.current = true;
    el.scrollLeft = left;
  }, [dayW, dayStarts, todayIndex, now]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    // The day a third of the way into the view, where a phone puts the present moment.
    const focus = el.scrollLeft + (el.clientWidth - LABEL_W) / 3;
    dayRef.current = Math.min(days - 1, Math.max(0, Math.floor(focus / dayW)));
    setDay(dayRef.current);
  }, [days, dayW]);

  const goTo = (index: number) => {
    const target = Math.min(days - 1, Math.max(0, index));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.current?.scrollTo({ left: target * dayW, behavior: reduce ? "auto" : "smooth" });
  };

  // A mouse drags the strip like a map; touch scrolls natively.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !scroller.current) return;
    drag.current = { x: e.clientX, left: scroller.current.scrollLeft, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !scroller.current) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 4) d.moved = true;
    if (d.moved) scroller.current.scrollLeft = d.left - dx;
  };
  const endDrag = () => {
    // Let the click that ends a drag through only if nothing moved.
    const moved = drag.current?.moved;
    drag.current = null;
    if (moved) {
      const swallow = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    }
  };

  /** Where a moment sits on the strip, in pixels from the first midnight. */
  const x = (ms: number) => {
    if (ms <= dayStarts[0]!) return 0;
    for (let i = 0; i < days; i++) {
      const a = dayStarts[i]!;
      const b = dayStarts[i + 1]!;
      if (ms < b) return i * dayW + ((ms - a) / (b - a)) * dayW;
    }
    return days * dayW;
  };

  const hourLabelEvery = dayW / 24 >= 52 ? 1 : dayW / 24 >= 36 ? 2 : 3;
  const time = (ms: number) =>
    format.dateTime(new Date(ms), { hour: "numeric", minute: "2-digit", timeZone: OPERATOR_TIME_ZONE });
  const dayLabel = (i: number) =>
    format.dateTime(new Date(dayStarts[i]!), {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: OPERATOR_TIME_ZONE,
    });
  const shortDay = (i: number) =>
    format.dateTime(new Date(dayStarts[i]!), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: OPERATOR_TIME_ZONE,
    });
  const onDay = flights.filter((f) => f.departs < dayStarts[day + 1]! && f.lands > dayStarts[day]!).length;
  const width = days * dayW;
  const nowX = x(now);
  const showNow = now >= dayStarts[0]! && now < dayStarts[days]!;

  return (
    <section aria-labelledby="timeline-title" className="bg-surface border-border shadow-card rounded-xl border">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4 sm:px-6">
        <div className="min-w-0">
          <h2 id="timeline-title" className="text-[17px] leading-7 font-medium tracking-[-0.005em]">
            {day === todayIndex ? t("today") : <span className="first-letter:uppercase">{dayLabel(day)}</span>}
          </h2>
          <p className="text-muted text-[13px]" aria-live="polite">
            {day === todayIndex ? <span className="first-letter:uppercase">{dayLabel(day)} · </span> : null}
            {t("count", { count: onDay })}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => goTo(day - 1)}
            disabled={day === 0}
            aria-label={t("previous")}
            className="border-border hover:bg-surface-muted inline-flex size-8 items-center justify-center rounded-md border transition-colors disabled:opacity-40"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => goTo(todayIndex)}
            disabled={day === todayIndex}
            className="border-border hover:bg-surface-muted inline-flex h-8 items-center rounded-md border px-3 text-[13px] font-medium transition-colors disabled:opacity-40"
          >
            {t("todayButton")}
          </button>
          <button
            type="button"
            onClick={() => goTo(day + 1)}
            disabled={day === days - 1}
            aria-label={t("next")}
            className="border-border hover:bg-surface-muted inline-flex size-8 items-center justify-center rounded-md border transition-colors disabled:opacity-40"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </header>

      <div
        ref={scroller}
        role="region"
        aria-label={t("region")}
        tabIndex={0}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        className="border-border [scrollbar-width:thin] overflow-x-auto overscroll-x-contain border-t select-none focus-visible:outline-offset-[-2px]"
      >
        <div className="relative" style={{ width: width + LABEL_W }}>
          {/* The clock face: hours along the top, a line per hour, a stronger one at midnight. */}
          <div className="border-border flex h-9 border-b">
            <div className="bg-surface border-border sticky left-0 z-20 shrink-0 border-r" style={{ width: LABEL_W }} />
            <div className="relative" style={{ width }}>
              {Array.from({ length: days }, (_, d) =>
                Array.from({ length: 24 }, (_, h) => {
                  const left = d * dayW + (h / 24) * dayW;
                  if (h === 0)
                    return (
                      <span
                        key={`${d}-${h}`}
                        className="text-text absolute top-0 flex h-full items-center pl-2 text-[11px] font-semibold whitespace-nowrap first-letter:uppercase"
                        style={{ left }}
                      >
                        {shortDay(d)}
                      </span>
                    );
                  // Every few hours, and none crowding the date at midnight.
                  if (h % hourLabelEvery || (h / 24) * dayW < 84) return null;
                  return (
                    <span
                      key={`${d}-${h}`}
                      className="tabular text-muted absolute top-0 flex h-full -translate-x-1/2 items-center text-[11px]"
                      style={{ left }}
                    >
                      {time(dayStarts[d]! + h * 3_600_000)}
                    </span>
                  );
                }),
              )}
              {showNow ? (
                <span
                  className="bg-danger absolute bottom-0 h-1.5 w-1.5 -translate-x-1/2 translate-y-1/2 rounded-full"
                  style={{ left: nowX }}
                  aria-hidden
                />
              ) : null}
            </div>
          </div>

          <div className="relative">
            <ol>
              {lanes.map((lane) => (
                <li key={lane.id} className="border-border flex border-b last:border-b-0" style={{ height: LANE_H }}>
                  <div
                    className="bg-surface border-border sticky left-0 z-20 flex shrink-0 flex-col justify-center border-r px-3"
                    style={{ width: LABEL_W }}
                  >
                    <span className="text-[13px] font-medium">{lane.registration}</span>
                    {lane.model ? <span className="text-muted truncate text-[11px]">{lane.model}</span> : null}
                  </div>
                  <div className="relative" style={{ width }}>
                    {flights
                      .filter((f) => f.aircraftId === lane.id)
                      .map((f) => {
                        const left = x(f.departs);
                        const w = Math.max(8, x(f.lands) - left);
                        const label = t("flightLabel", {
                          from: f.from,
                          to: f.to,
                          registration: f.registration,
                          departs: time(f.departs),
                          lands: time(f.lands),
                          status: tf(f.shown),
                        });
                        return (
                          <Link
                            key={f.id}
                            href={`/admin/flights/${f.id}`}
                            aria-label={label}
                            title={label}
                            draggable={false}
                            className={cn(
                              "absolute top-2 bottom-2 z-10 flex items-center gap-1.5 overflow-hidden rounded-md border px-2 text-[12px] font-medium whitespace-nowrap transition-[filter] hover:brightness-125",
                              BAR[f.shown],
                            )}
                            style={{ left, width: w }}
                          >
                            {f.shown === "in_flight" ? <LiveDot className="size-2" /> : null}
                            {w > 70 ? (
                              <span className="truncate">
                                {f.from} → {f.to}
                                {w > 150 ? (
                                  <span className="text-muted tabular font-normal">
                                    {" "}
                                    · {time(f.departs)}–{time(f.lands)}
                                  </span>
                                ) : null}
                              </span>
                            ) : null}
                          </Link>
                        );
                      })}
                  </div>
                </li>
              ))}
            </ol>
            {/* Grid lines and the present moment, drawn under the bars. */}
            <div aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left: LABEL_W, width }}>
              {Array.from({ length: days * 24 }, (_, i) => (
                <span
                  key={i}
                  className={cn("absolute inset-y-0 w-px", i % 24 === 0 ? "bg-border" : "bg-border/40")}
                  style={{ left: Math.floor(i / 24) * dayW + ((i % 24) / 24) * dayW }}
                />
              ))}
              {showNow ? <span className="bg-danger absolute inset-y-0 z-10 w-px" style={{ left: nowX }} /> : null}
            </div>
          </div>
          {lanes.length === 0 ? <p className="text-muted px-6 py-8 text-sm">{t("noAircraft")}</p> : null}
        </div>
      </div>
      <p className="text-muted border-border border-t px-5 py-2.5 text-[12px] sm:px-6">{t("hint")}</p>
    </section>
  );
}
