"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { LiveDot } from "@/components/ui/live-dot";
import type { FlightDisplayStatus } from "@/lib/flight-status";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { cn } from "@/lib/utils";

export type TimelineFlight = {
  id: string;
  registration: string;
  model: string | null;
  photo: string | StaticImageData;
  /** A photo the team uploaded (served as is) rather than one of the bundled ones. */
  uploaded: boolean;
  from: string;
  to: string;
  /** Epoch milliseconds. */
  departs: number;
  lands: number;
  shown: FlightDisplayStatus;
  ownerName: string | null;
};

const ROW_H = 52;
const ROW_GAP = 10;
/** The tag pinned at take-off: photo, registration, route. */
const TAG_W = 156;
const RULER_H = 52;
const MIN_ROWS = 2;

const TAG: Record<FlightDisplayStatus, string> = {
  in_flight: "border-live/45 bg-live/10",
  scheduled: "border-border bg-surface-muted",
  to_close: "border-warning/50 bg-warning/10",
  completed: "border-border bg-surface-sunken text-muted",
  cancelled: "border-border border-dashed bg-transparent opacity-60",
};
const LINE: Record<FlightDisplayStatus, string> = {
  in_flight: "bg-live",
  scheduled: "bg-accent",
  to_close: "bg-warning",
  completed: "bg-faint/50",
  cancelled: "bg-border",
};

/**
 * Flights packed into as few rows as they need: a new row only when two would
 * overlap on screen (the flight itself, or its tag when the flight is short).
 */
function pack(flights: TimelineFlight[], x: (ms: number) => number) {
  const ends: number[] = [];
  const rows = new Map<string, number>();
  for (const f of [...flights].sort((a, b) => a.departs - b.departs)) {
    const start = x(f.departs);
    const end = Math.max(x(f.lands), start + TAG_W) + 8;
    let row = ends.findIndex((e) => e <= start);
    if (row === -1) row = ends.push(0) - 1;
    ends[row] = end;
    rows.set(f.id, row);
  }
  return { rows, count: Math.max(MIN_ROWS, ends.length) };
}

/**
 * The day as a clock unrolled: one strip, midnight to midnight, every flight a
 * bar from take-off to landing with its aircraft's photo. Below runs a ruler
 * like a watch's bezel: a fine line every five minutes, a longer one at the
 * quarter hours, the longest at each hour. The strip slides continuously from
 * one day into the next, by drag, swipe, trackpad or the arrows.
 */
export function FlightTimeline({
  flights,
  dayStarts,
  todayIndex,
  now,
}: {
  flights: TimelineFlight[];
  /** Each day's midnight in Québec time, plus the midnight that ends the last day (epoch ms). */
  dayStarts: number[];
  todayIndex: number;
  now: number;
}) {
  const t = useTranslations("timeline");
  const tf = useTranslations("flights.statuses");
  const format = useFormatter();
  const scroller = useRef<HTMLDivElement>(null);
  const [dayW, setDayW] = useState(0);
  const [day, setDay] = useState(todayIndex);
  const dayRef = useRef(todayIndex);
  const days = dayStarts.length - 1;

  // A whole day fills the strip, whatever the screen.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setDayW(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (scroller.current && dayW) scroller.current.scrollLeft = dayRef.current * dayW;
  }, [dayW]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el || !dayW) return;
    dayRef.current = Math.min(days - 1, Math.max(0, Math.round(el.scrollLeft / dayW)));
    setDay(dayRef.current);
  }, [days, dayW]);

  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const goTo = (index: number) => {
    const target = Math.min(days - 1, Math.max(0, index));
    scroller.current?.scrollTo({ left: target * dayW, behavior: reduceMotion() ? "auto" : "smooth" });
  };

  // A mouse drags the strip like a dial and lets it coast; touch and trackpads scroll natively.
  const drag = useRef<{ x: number; left: number; moved: boolean; v: number; at: number } | null>(null);
  const coast = useRef(0);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !scroller.current) return;
    cancelAnimationFrame(coast.current);
    drag.current = { x: e.clientX, left: scroller.current.scrollLeft, moved: false, v: 0, at: e.timeStamp };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = scroller.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 4) d.moved = true;
    if (!d.moved) return;
    const next = d.left - dx;
    const dt = Math.max(1, e.timeStamp - d.at);
    d.v = (el.scrollLeft - next) / dt;
    d.at = e.timeStamp;
    el.scrollLeft = next;
  };
  const endDrag = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    // The click that ends a drag doesn't open a flight.
    const swallow = (ev: MouseEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    if (reduceMotion()) return;
    let v = -d.v * 16;
    const step = () => {
      const el = scroller.current;
      if (!el || Math.abs(v) < 0.5) return;
      el.scrollLeft += v;
      v *= 0.94;
      coast.current = requestAnimationFrame(step);
    };
    coast.current = requestAnimationFrame(step);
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
  const { rows, count } = pack(flights, x);

  const time = (ms: number) =>
    format.dateTime(new Date(ms), { hour: "numeric", minute: "2-digit", timeZone: OPERATOR_TIME_ZONE });
  const hourLabel = (ms: number) => format.dateTime(new Date(ms), { hour: "numeric", timeZone: OPERATOR_TIME_ZONE });
  const dayLabel = (i: number, style: "long" | "short") =>
    format.dateTime(new Date(dayStarts[i]!), {
      weekday: style,
      day: "numeric",
      month: style,
      timeZone: OPERATOR_TIME_ZONE,
    });

  const onDay = flights.filter((f) => f.departs < dayStarts[day + 1]! && f.lands > dayStarts[day]!);
  const width = days * dayW;
  const trackH = count * ROW_H + (count - 1) * ROW_GAP + 24;
  const showNow = now >= dayStarts[0]! && now < dayStarts[days]!;
  const hourEvery = dayW / 24 >= 44 ? 1 : dayW / 24 >= 22 ? 3 : 6;

  // The bezel, one path per weight per day: cheap to draw however many days the strip holds.
  const ticks = useMemo(() => {
    if (!dayW) return [];
    return Array.from({ length: days }, (_, d) => {
      let fine = "";
      let quarter = "";
      let hour = "";
      for (let m = 5; m < 1440; m += 5) {
        const px = (d * dayW + (m / 1440) * dayW).toFixed(1);
        if (m % 60 === 0) hour += `M${px} 0v14`;
        else if (m % 15 === 0) quarter += `M${px} 0v8`;
        else fine += `M${px} 0v4`;
      }
      return { fine, quarter, hour };
    });
  }, [days, dayW]);

  return (
    <section aria-labelledby="timeline-title" className="bg-surface border-border shadow-card rounded-xl border">
      <header className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5 pb-4 sm:px-6">
        <div className="min-w-0">
          <p className="text-muted text-[13px]">{day === todayIndex ? t("today") : t("schedule")}</p>
          <h2
            id="timeline-title"
            className="mt-0.5 text-[22px] leading-8 font-normal tracking-[-0.01em] first-letter:uppercase"
          >
            {dayLabel(day, "long")}
          </h2>
          <p className="text-muted mt-0.5 text-[13px]" aria-live="polite">
            {t("count", { count: onDay.length })}
            {onDay.some((f) => f.shown === "in_flight") ? (
              <span className="text-live ml-2 inline-flex items-center gap-1.5">
                <LiveDot className="size-2" />
                {t("flying", { count: onDay.filter((f) => f.shown === "in_flight").length })}
              </span>
            ) : null}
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
        className="relative cursor-grab [scrollbar-width:none] overflow-x-auto overscroll-x-contain select-none focus-visible:outline-offset-[-2px] active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
      >
        {dayW ? (
          <div className="relative" style={{ width }}>
            {/* The flights, stacked only where they overlap. */}
            <ol className="relative" style={{ height: trackH }}>
              {flights.map((f) => {
                const left = x(f.departs);
                const w = Math.max(4, x(f.lands) - left);
                const label = t("flightLabel", {
                  from: f.from,
                  to: f.to,
                  registration: f.registration,
                  departs: time(f.departs),
                  lands: time(f.lands),
                  status: tf(f.shown),
                });
                return (
                  <li
                    key={f.id}
                    className="absolute"
                    style={{ left, top: 14 + rows.get(f.id)! * (ROW_H + ROW_GAP), height: ROW_H }}
                  >
                    <Link
                      href={`/admin/flights/${f.id}`}
                      aria-label={label}
                      title={label}
                      draggable={false}
                      className="group flex flex-col gap-1.5"
                    >
                      {/* The tag at take-off. */}
                      <span
                        className={cn(
                          "flex h-[38px] items-center gap-2 overflow-hidden rounded-md border p-[3px] pr-2.5 transition-[filter] group-hover:brightness-125",
                          TAG[f.shown],
                        )}
                        style={{ width: TAG_W }}
                      >
                        <span className="bg-surface-muted relative h-full w-11 shrink-0 overflow-hidden rounded-[4px]">
                          <Image
                            src={f.photo}
                            unoptimized={f.uploaded}
                            alt=""
                            fill
                            sizes="44px"
                            className="object-cover"
                            draggable={false}
                          />
                        </span>
                        <span className="min-w-0 leading-tight">
                          <span className="flex items-center gap-1.5 text-[12px] font-semibold">
                            {f.shown === "in_flight" ? <LiveDot className="size-1.5" /> : null}
                            <span className={cn("truncate", f.shown === "cancelled" && "line-through")}>
                              {f.registration}
                            </span>
                          </span>
                          <span className="text-muted tabular block truncate text-[11px]">
                            {f.from} → {f.to}
                          </span>
                        </span>
                      </span>
                      {/* The flight itself: take-off to landing, to scale. */}
                      <span className={cn("block h-1 rounded-full", LINE[f.shown])} style={{ width: w }} />
                    </Link>
                  </li>
                );
              })}
            </ol>

            {/* The bezel: five minutes, quarter hours, hours; the date at each midnight. */}
            <div className="border-border relative border-t" style={{ height: RULER_H }} aria-hidden>
              <svg width={width} height={16} className="absolute top-0 left-0 overflow-visible">
                {ticks.map((d, i) => (
                  <g key={i}>
                    <path d={d.fine} className="stroke-border" strokeWidth={1} />
                    <path d={d.quarter} className="stroke-faint/60" strokeWidth={1} />
                    <path d={d.hour} className="stroke-text/70" strokeWidth={1.25} />
                    <path d={`M${i * dayW} 0v${RULER_H}`} className="stroke-text/50" strokeWidth={1.25} />
                  </g>
                ))}
              </svg>
              {Array.from({ length: days }, (_, d) =>
                Array.from({ length: 24 }, (_, h) => {
                  if (h === 0)
                    return (
                      <span
                        key={`${d}-0`}
                        className="text-text absolute top-[22px] pl-2 text-[11px] font-semibold whitespace-nowrap first-letter:uppercase"
                        style={{ left: d * dayW }}
                      >
                        {dayLabel(d, "short")}
                      </span>
                    );
                  if (h % hourEvery || (h / 24) * dayW < 100) return null;
                  return (
                    <span
                      key={`${d}-${h}`}
                      className="tabular text-muted absolute top-[22px] -translate-x-1/2 text-[11px] whitespace-nowrap"
                      style={{ left: d * dayW + (h / 24) * dayW }}
                    >
                      {hourLabel(dayStarts[d]! + h * 3_600_000)}
                    </span>
                  );
                }),
              )}
            </div>

            {/* Now: one needle through the flights and the bezel. */}
            {showNow ? (
              <div className="pointer-events-none absolute inset-y-0 z-10" style={{ left: x(now) }} aria-hidden>
                <span className="bg-danger absolute inset-y-0 w-px" />
                <span className="bg-danger absolute top-0 size-2 -translate-x-[3.5px] rounded-full" />
              </div>
            ) : null}
          </div>
        ) : (
          <div style={{ height: 14 + MIN_ROWS * ROW_H + ROW_GAP + 28 + RULER_H }} />
        )}
      </div>
      <p className="text-muted border-border border-t px-5 py-2.5 text-[12px] sm:px-6">{t("hint")}</p>
    </section>
  );
}
