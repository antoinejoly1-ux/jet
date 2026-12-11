import type { ReactNode } from "react";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { cn } from "@/lib/utils";

type Stat = { label: string; value: ReactNode; caption?: ReactNode };

/**
 * Totals above a list (Midday's open / overdue / paid): stat cards side by
 * side from a tablet up; on a phone, one quiet card with a row per figure,
 * so three totals don't push the list below the fold.
 */
export function StatSummary({ stats, className }: { stats: Stat[]; className?: string }) {
  const cols =
    stats.length === 2 ? "sm:grid-cols-2 lg:grid-cols-2" : stats.length === 3 ? "sm:grid-cols-3 lg:grid-cols-3" : "";
  return (
    <div className={className}>
      <InstrumentStrip className={cn("hidden sm:grid", cols)}>
        {stats.map((s) => (
          <Instrument key={s.label} label={s.label} value={s.value} caption={s.caption} />
        ))}
      </InstrumentStrip>
      <dl className="bg-surface border-border shadow-card divide-border divide-y rounded-xl border sm:hidden">
        {stats.map((s) => (
          <div key={s.label} className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0">
              <dt className="text-sm">{s.label}</dt>
              {s.caption ? <dd className="text-muted text-[13px]">{s.caption}</dd> : null}
            </div>
            <dd className="tabular shrink-0 text-xl leading-7 tracking-[-0.01em]">{s.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
