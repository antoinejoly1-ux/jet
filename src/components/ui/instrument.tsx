import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Key figures side by side: a grid of quiet cards (Mercury's balance cards, Midday's invoice totals). */
export function InstrumentStrip({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn("stagger grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4", className)}>{children}</dl>;
}

/** One figure: a label, the number set large and regular, an optional line and a thin meter. */
export function Instrument({
  label,
  value,
  caption,
  meter,
  href,
}: {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  meter?: number | null;
  /** Where the figure leads: the whole card becomes a link. */
  href?: Route;
}) {
  const percent = meter != null ? Math.min(100, Math.max(0, Math.round(meter * 100))) : null;
  const body = (
    <>
      <dt className="text-muted text-[13px] font-medium">
        {href ? (
          // A stretched link: the whole card is clickable while the dt/dd structure stays valid.
          <Link href={href} className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className="tabular mt-2 text-2xl leading-8 font-normal tracking-[-0.01em] sm:text-[28px] sm:leading-9">
        {value}
      </dd>
      {caption ? <dd className="text-muted mt-0.5 text-[13px]">{caption}</dd> : null}
      {percent != null ? (
        <dd className="mt-3">
          <div
            className="bg-surface-muted h-1.5 w-full overflow-hidden rounded-full"
            role="meter"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div className="bg-accent h-full rounded-full" style={{ width: `${percent}%` }} />
          </div>
        </dd>
      ) : null}
    </>
  );
  const box = "bg-surface border-border shadow-card min-w-0 rounded-xl border p-4 sm:p-5";
  return (
    <div
      className={cn(
        box,
        href &&
          "hover:border-faint has-[a:focus-visible]:ring-accent/30 relative transition-colors has-[a:focus-visible]:ring-[3px]",
      )}
    >
      {body}
    </div>
  );
}
