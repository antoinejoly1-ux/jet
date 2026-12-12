import { Plane } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A flight's route as a boarding pass sets it: the two airport codes large and
 * even, each city small and muted beneath, a hairline with a small plane between
 * them and the time in the air above it.
 *
 * Visual only (aria-hidden): the caller gives the words, e.g. « CYHU → KTEB »,
 * so the row reads and searches as before. Every size and colour is in the
 * class lists below, to restyle in one place.
 */
export function RouteCodes({
  from,
  to,
  fromCity,
  toCity,
  duration,
  muted = false,
  className,
}: {
  from: string;
  to: string;
  fromCity?: string | null;
  toCity?: string | null;
  duration?: string | null;
  /** A cancelled flight: greyed out and struck through. */
  muted?: boolean;
  className?: string;
}) {
  const code = cn(
    "tabular block text-[17px] leading-6 font-medium tracking-[0.04em]",
    muted && "text-muted line-through",
  );
  const city = "text-muted block truncate text-[11.5px] leading-4";
  return (
    <span
      aria-hidden
      className={cn(
        "grid w-full grid-cols-[5.25rem_minmax(36px,1fr)_5.25rem] items-center gap-x-2.5 sm:grid-cols-[6.5rem_minmax(56px,1fr)_6.5rem] sm:gap-x-3",
        className,
      )}
    >
      <span className="min-w-0">
        <span className={code}>{from}</span>
        {fromCity ? <span className={city}>{fromCity}</span> : null}
      </span>
      <span className="text-faint flex min-w-0 flex-col items-center gap-0.5 pb-3.5">
        <span className="tabular text-muted text-[11px] leading-4 whitespace-nowrap">{duration ?? " "}</span>
        <span className="flex w-full items-center gap-1.5">
          <span className="bg-border h-px flex-1" />
          <Plane className="size-3.5 shrink-0 rotate-45" strokeWidth={1.5} />
          <span className="bg-border h-px flex-1" />
        </span>
      </span>
      <span className="min-w-0 text-right">
        <span className={code}>{to}</span>
        {toCity ? <span className={city}>{toCity}</span> : null}
      </span>
    </span>
  );
}
