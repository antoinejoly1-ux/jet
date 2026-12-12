"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { LiveDot } from "@/components/ui/live-dot";
import type { FlightDisplayStatus } from "@/lib/flight-status";
import { formatHours } from "@/lib/format";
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

const ROW_H = 38;
const ROW_GAP = 8;
/** Room above the first row and below the last. */
const TRACK_PAD = 10;
/** A bar this wide holds the photo and the words; a shorter one keeps the photo and sets the words beside it. */
const INSIDE_W = 156;
/** Room the words take beside a short bar (registration, then route and duration). */
const OUTSIDE_W = 128;
const OUTSIDE_GAP = 6;
const RULER_H = 40;
const MIN_ROWS = 2;

/**
 * Each flight is a translucent bar from take-off to landing, so its length is
 * how long it flies; the status tints it.
 */
const BAR: Record<FlightDisplayStatus, string> = {
  in_flight: "border-live/60 bg-live/20",
  scheduled: "border-accent/55 bg-accent/20",
  to_close: "border-warning/60 bg-warning/20",
  completed: "border-faint/35 bg-faint/15",
  cancelled: "border-border border-dashed bg-transparent opacity-60",
};

/**
 * How a flight's bar is drawn: its width on screen, and where its words go —
 * inside a long bar, else beside it: to the right, or to the left when the
 * right would run past the end of the day on screen.
 */
function shape(f: TimelineFlight, x: (ms: number) => number, dayW: number) {
  const left = x(f.departs);
  const width = Math.max(ROW_H, x(f.lands) - left);
  if (width >= INSIDE_W) return { left, width, words: "inside" as const, from: left, to: left + width };
  const dayAt = dayW > 0 ? Math.floor(left / dayW) * dayW : 0;
  const fitsRight = dayW <= 0 || left + width + OUTSIDE_GAP + OUTSIDE_W <= dayAt + dayW;
  const fitsLeft = left - OUTSIDE_GAP - OUTSIDE_W >= dayAt;
  return !fitsRight && fitsLeft
    ? { left, width, words: "left" as const, from: left - OUTSIDE_GAP - OUTSIDE_W, to: left + width }
    : { left, width, words: "right" as const, from: left, to: left + width + OUTSIDE_GAP + OUTSIDE_W };
}

/**
 * Flights packed into as few rows as they need: a new row only when two would
 * overlap on screen (the bar itself, or the words beside a short one).
 */
function pack(flights: TimelineFlight[], x: (ms: number) => number, dayW: number) {
  const ends: number[] = [];
  const rows = new Map<string, number>();
  const spans = flights.map((f) => ({ f, ...shape(f, x, dayW) })).sort((a, b) => a.from - b.from);
  for (const { f, from: start, to } of spans) {
    const end = to + 10;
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
  const locale = useLocale();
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

  // The strip moves a whole day at a time, like a dial clicking into place: touch and trackpads
  // snap natively (one day per swipe); a mouse drags it and, on release, it settles on the day
  // the drag was heading for.
  const drag = useRef<{ x: number; left: number; moved: boolean; v: number; at: number } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const el = scroller.current;
    if (e.pointerType !== "mouse" || e.button !== 0 || !el) return;
    drag.current = { x: e.clientX, left: el.scrollLeft, moved: false, v: 0, at: e.timeStamp };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = scroller.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 4) {
      d.moved = true;
      el.style.scrollSnapType = "none";
    }
    if (!d.moved) return;
    const next = d.left - dx;
    d.v = (next - el.scrollLeft) / Math.max(1, e.timeStamp - d.at);
    d.at = e.timeStamp;
    el.scrollLeft = next;
  };
  const endDrag = () => {
    const d = drag.current;
    const el = scroller.current;
    drag.current = null;
    if (!d?.moved || !el || !dayW) return;
    // The click that ends a drag doesn't open a flight.
    const swallow = (ev: MouseEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    const from = Math.round(d.left / dayW);
    const moved = el.scrollLeft - d.left;
    // A short flick or a fifth of a day is enough to click over to the next day.
    const step = Math.abs(moved) > dayW * 0.2 || Math.abs(d.v) > 0.35 ? Math.sign(moved || d.v) : 0;
    const target = Math.min(days - 1, Math.max(0, from + step));
    el.scrollTo({ left: target * dayW, behavior: reduceMotion() ? "auto" : "smooth" });
    const restore = () => {
      el.style.scrollSnapType = "";
    };
    if ("onscrollend" in el) el.addEventListener("scrollend", restore, { once: true });
    else setTimeout(restore, 500);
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
  const { rows, count } = pack(flights, x, dayW);

  /** How long it flies: « 55 min » under an hour, else hours and minutes as everywhere else. */
  const duration = (ms: number) => {
    const minutes = Math.round(ms / 60_000);
    return minutes < 60 ? `${minutes}${locale.startsWith("fr") ? " min" : "m"}` : formatHours(minutes, locale);
  };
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
  const flying = onDay.filter((f) => f.shown === "in_flight").length;
  const width = days * dayW;
  const trackH = count * ROW_H + (count - 1) * ROW_GAP + TRACK_PAD * 2;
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
      {/* One line: the day, then the arrows. The counts are for screen readers; the fleet beside says who's flying. */}
      <header className="flex items-center justify-between gap-3 py-2.5 pr-2.5 pl-4 sm:pl-5">
        <h2 id="timeline-title" className="min-w-0 truncate text-[15px] leading-6 font-medium first-letter:uppercase">
          {day === todayIndex ? (
            <>
              {t("today")} <span className="text-faint">·</span>{" "}
            </>
          ) : null}
          <span className={cn(day === todayIndex && "text-muted font-normal")}>{dayLabel(day, "short")}</span>
        </h2>
        <p className="sr-only" aria-live="polite">
          {dayLabel(day, "long")}, {t("count", { count: onDay.length })}
          {flying ? `, ${t("flying", { count: flying })}` : ""}
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => goTo(day - 1)}
            disabled={day === 0}
            aria-label={t("previous")}
            className="pebble text-muted hover:text-text inline-flex size-8 items-center justify-center rounded-full transition-colors disabled:opacity-40"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => goTo(todayIndex)}
            disabled={day === todayIndex}
            className="pebble hover:bg-surface-muted inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors disabled:opacity-40"
          >
            {t("todayButton")}
          </button>
          <button
            type="button"
            onClick={() => goTo(day + 1)}
            disabled={day === days - 1}
            aria-label={t("next")}
            className="pebble text-muted hover:text-text inline-flex size-8 items-center justify-center rounded-full transition-colors disabled:opacity-40"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </header>

      <div
        ref={scroller}
        role="region"
        aria-label={t("region")}
        aria-describedby="timeline-hint"
        tabIndex={0}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        className="relative cursor-grab snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overscroll-x-contain select-none focus-visible:outline-offset-[-2px] active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
      >
        {dayW ? (
          <div className="relative" style={{ width }}>
            {/* One stop per day: the strip always comes to rest on a whole day. */}
            {Array.from({ length: days }, (_, d) => (
              <span
                key={d}
                aria-hidden
                className="pointer-events-none absolute top-0 h-px w-px snap-start snap-always"
                style={{ left: d * dayW }}
              />
            ))}
            {/* The flights, stacked only where they overlap. */}
            {/* Above the now-needle: bars and their words are opaque, so the needle never runs through text. */}
            <ol className="relative z-20" style={{ height: trackH }}>
              {flights.map((f) => {
                const { left, width, words: place } = shape(f, x, dayW);
                const inside = place === "inside";
                const label = t("flightLabel", {
                  from: f.from,
                  to: f.to,
                  registration: f.registration,
                  departs: time(f.departs),
                  lands: time(f.lands),
                  status: tf(f.shown),
                });
                const words = (
                  <span className="min-w-0 leading-tight">
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold">
                      {f.shown === "in_flight" ? <LiveDot className="size-1.5 shrink-0" /> : null}
                      <span className={cn("truncate", f.shown === "cancelled" && "line-through")}>
                        {f.registration}
                      </span>
                    </span>
                    <span className="text-text/85 tabular block truncate text-[11px]">
                      {f.from} → <span className="text-text font-semibold">{f.to}</span> ·{" "}
                      {duration(f.lands - f.departs)}
                    </span>
                  </span>
                );
                return (
                  <li
                    key={f.id}
                    className="absolute"
                    style={{ left, top: TRACK_PAD + rows.get(f.id)! * (ROW_H + ROW_GAP), height: ROW_H }}
                  >
                    <Link
                      href={`/admin/flights/${f.id}`}
                      aria-label={label}
                      title={label}
                      draggable={false}
                      className="group relative flex h-full items-center"
                    >
                      {/* The flight itself, take-off to landing, to scale; never narrower than its photo. */}
                      <span
                        aria-hidden
                        className="bg-surface absolute inset-y-0 left-0 overflow-hidden rounded-full"
                        style={{ width }}
                      >
                        <span
                          className={cn(
                            "absolute inset-0 rounded-full border transition-[filter] group-hover:brightness-150",
                            BAR[f.shown],
                          )}
                        />
                      </span>
                      {/* The aircraft at the start; the words inside a long bar (clipped to it), beside a short one. */}
                      <span
                        className="relative flex h-full items-center gap-2 py-[3px] pl-[3px] whitespace-nowrap"
                        style={inside ? { width, paddingRight: 14 } : undefined}
                      >
                        <span className="bg-surface-muted ring-background relative size-8 shrink-0 overflow-hidden rounded-full ring-2">
                          <Image
                            src={f.photo}
                            unoptimized={f.uploaded}
                            alt=""
                            fill
                            sizes="32px"
                            className="object-cover"
                            draggable={false}
                          />
                        </span>
                        {inside ? words : null}
                      </span>
                      {inside ? null : (
                        <span
                          className="bg-surface absolute top-1/2 flex -translate-y-1/2 rounded-md py-0.5 pr-1.5 pl-1"
                          style={
                            place === "left"
                              ? { right: `calc(100% + ${OUTSIDE_GAP}px)`, maxWidth: OUTSIDE_W }
                              : { left: width + OUTSIDE_GAP, maxWidth: OUTSIDE_W }
                          }
                        >
                          {words}
                        </span>
                      )}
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
                        className="text-text absolute top-[18px] pl-2 text-[11px] font-semibold whitespace-nowrap first-letter:uppercase"
                        style={{ left: d * dayW }}
                      >
                        {dayLabel(d, "short")}
                      </span>
                    );
                  if (h % hourEvery || (h / 24) * dayW < 100) return null;
                  return (
                    <span
                      key={`${d}-${h}`}
                      className="tabular text-muted absolute top-[18px] -translate-x-1/2 text-[11px] whitespace-nowrap"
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
          <div style={{ height: TRACK_PAD * 2 + MIN_ROWS * ROW_H + (MIN_ROWS - 1) * ROW_GAP + RULER_H }} />
        )}
      </div>
      <p id="timeline-hint" className="sr-only">
        {t("hint")}
      </p>
    </section>
  );
}
