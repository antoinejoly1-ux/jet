import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Stat = { label: string; value: ReactNode; caption?: ReactNode };

/**
 * Totals above a list (Midday's open / overdue / paid). One list, drawn two ways:
 * on a phone, one quiet card with a row per figure so three totals don't push the
 * list below the fold; from a tablet up, stat cards side by side.
 */
export function StatSummary({ stats, className }: { stats: Stat[]; className?: string }) {
  const cols = stats.length === 2 ? "sm:grid-cols-2" : stats.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4";
  return (
    <dl
      className={cn(
        "bg-surface border-border shadow-card divide-border divide-y rounded-xl border",
        "sm:grid sm:gap-4 sm:divide-y-0 sm:border-0 sm:bg-transparent sm:shadow-none",
        cols,
        className,
      )}
    >
      {stats.map((s) => (
        <div
          key={s.label}
          className={cn(
            "flex items-center justify-between gap-4 px-4 py-3.5",
            "sm:bg-surface sm:border-border sm:shadow-card sm:min-w-0 sm:flex-col sm:items-start sm:justify-start sm:gap-0 sm:rounded-xl sm:border sm:p-5",
          )}
        >
          <dt className="min-w-0 text-sm sm:text-[13px] sm:font-medium">
            <span className="sm:text-muted">{s.label}</span>
            {s.caption ? <span className="text-muted block text-[13px] font-normal sm:hidden">{s.caption}</span> : null}
          </dt>
          <dd className="tabular shrink-0 text-xl leading-7 tracking-[-0.01em] sm:mt-2 sm:text-[28px] sm:leading-9">
            {s.value}
          </dd>
          {s.caption ? <dd className="text-muted mt-0.5 hidden text-[13px] sm:block">{s.caption}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
