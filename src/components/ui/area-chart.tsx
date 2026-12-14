"use client";

import { useState, type PointerEvent } from "react";
import { cn } from "@/lib/utils";

/**
 * A trend as Mercury draws it: a fine accent line over a soft fill that fades
 * down, no gridlines. It scales to its box. Hover (or touch) a month to read
 * it: a guide line, a dot on the curve and a small card with the label and value.
 */
export function AreaChart({
  values,
  points,
  height = 120,
  label,
  className,
}: {
  values: number[];
  /** What each point reads as when hovered (« Mars », « 1 234 $ »), in the same order as `values`. */
  points?: { label: string; value: string }[];
  height?: number;
  /** What the curve shows, for screen readers. */
  label: string;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 600;
  const pts = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  const max = Math.max(...pts);
  const min = Math.min(0, ...pts);
  const span = max - min || 1;
  const x = (i: number) => (i / (pts.length - 1)) * w;
  const y = (v: number) => 6 + (1 - (v - min) / span) * (height - 12);
  const line = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const id = `ac-${label.replace(/[^a-z0-9]/gi, "").slice(0, 24)}`;

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!points?.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    setHover(Math.round(ratio * (pts.length - 1)));
  };
  const at = hover !== null && points?.[hover] ? hover : null;
  const left = at !== null ? (at / (pts.length - 1)) * 100 : 0;

  return (
    <div
      className={cn("relative touch-pan-y", points?.length && "cursor-crosshair", className)}
      style={{ height }}
      onPointerMove={onMove}
      onPointerDown={onMove}
      onPointerLeave={() => setHover(null)}
    >
      <svg
        viewBox={`0 0 ${w} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
        className="block"
        style={{ width: "100%", height }}
      >
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${id})`} />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
      </svg>
      {at !== null ? (
        <div aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left: `${left}%` }}>
          <span className="bg-border absolute inset-y-0 w-px" />
          <span
            className="bg-accent ring-surface absolute size-2.5 -translate-x-[4.5px] -translate-y-1/2 rounded-full ring-2"
            style={{ top: y(pts[at]!) }}
          />
          <span
            className={cn(
              "border-border bg-surface shadow-float absolute top-1 rounded-lg border px-2.5 py-1.5 text-[12px] whitespace-nowrap",
              left > 70 ? "right-2" : "left-2",
            )}
          >
            <span className="text-muted block">{points![at]!.label}</span>
            <span className="tabular block font-semibold">{points![at]!.value}</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
