import { Plane } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * An airport code as a departure board shows it: one split-flap tile per letter,
 * monospaced, with the hinge line across the middle. The letters flap in one
 * after the other when the row appears (not with reduced motion).
 */
function FlapCode({ code, muted, align }: { code: string; muted: boolean; align: "start" | "end" }) {
  return (
    <span className={cn("flex gap-[3px]", align === "end" && "justify-end", muted && "opacity-45")}>
      {[...code].map((letter, i) => (
        <span
          key={i}
          style={{ animationDelay: `${i * 55}ms` }}
          className={cn(
            "animate-flap-in bg-surface-muted border-border relative grid h-[26px] w-[18px] place-items-center overflow-hidden rounded-[4px] border font-mono text-[13px] leading-none font-medium sm:h-[30px] sm:w-[22px] sm:text-[15px]",
            // The hinge: a hairline in the page colour, a shade lighter on the top half.
            "before:bg-text/[0.04] before:absolute before:inset-x-0 before:top-0 before:h-1/2",
            "after:bg-background after:absolute after:inset-x-0 after:top-1/2 after:h-px after:-translate-y-1/2",
            muted ? "text-muted" : "text-text",
          )}
        >
          <span className="relative">{letter}</span>
        </span>
      ))}
    </span>
  );
}

/**
 * A flight's route as a departure board sets it: the two airport codes in
 * split-flap tiles, each city small and muted beneath, a hairline with a small
 * plane between them and the time in the air above it.
 *
 * Visual only (aria-hidden): the caller gives the words, e.g. « CYHU → KTEB »,
 * so the row reads and searches as before.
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
  /** A cancelled flight: dimmed. */
  muted?: boolean;
  className?: string;
}) {
  const city = "text-muted mt-1 block truncate text-[11.5px] leading-4";
  return (
    <span
      aria-hidden
      className={cn(
        "grid w-full grid-cols-[5.25rem_minmax(36px,1fr)_5.25rem] items-center gap-x-2.5 sm:grid-cols-[6.5rem_minmax(56px,1fr)_6.5rem] sm:gap-x-3",
        className,
      )}
    >
      <span className="min-w-0">
        <FlapCode code={from} muted={muted} align="start" />
        {fromCity ? <span className={city}>{fromCity}</span> : null}
      </span>
      <span className="text-faint flex min-w-0 flex-col items-center gap-0.5 pb-3.5">
        <span className="tabular text-muted text-[11px] leading-4 whitespace-nowrap">{duration ?? " "}</span>
        <span className="flex w-full items-center gap-1.5">
          <span className="bg-border h-px flex-1" />
          <Plane className="size-3.5 shrink-0 rotate-45" strokeWidth={1.5} />
          <span className="bg-border h-px flex-1" />
        </span>
      </span>
      <span className="min-w-0 text-right">
        <FlapCode code={to} muted={muted} align="end" />
        {toCity ? <span className={city}>{toCity}</span> : null}
      </span>
    </span>
  );
}
