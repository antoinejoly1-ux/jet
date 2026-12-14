import { ArrowRight, Plane } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * How a tile is painted:
 * - `plain`: the page's grey, white letters. What has already flown.
 * - `ink`: the same grey, letters in the accent. What is coming up.
 * - `lime`: filled with the accent, near-black letters. What is happening now or needs a hand.
 */
export type FlapTone = "plain" | "ink" | "lime";
export type FlapSize = "sm" | "md" | "lg";

const SIZE: Record<FlapSize, string> = {
  sm: "h-[22px] w-[16px] rounded-[3px] text-[12px] sm:h-[24px] sm:w-[18px] sm:text-[13px]",
  md: "h-[26px] w-[18px] rounded-[4px] text-[13px] sm:h-[30px] sm:w-[22px] sm:text-[15px]",
  lg: "h-[34px] w-[25px] rounded-[5px] text-[18px] sm:h-[42px] sm:w-[31px] sm:text-[23px]",
};
const GAP: Record<FlapSize, string> = { sm: "gap-[2px]", md: "gap-[3px]", lg: "gap-[4px]" };

const TONE: Record<FlapTone, string> = {
  plain: "bg-surface-muted border-border text-text before:bg-text/[0.04] after:bg-background/45",
  ink: "bg-surface-muted border-border text-accent before:bg-text/[0.04] after:bg-background/45",
  lime: "bg-flap border-transparent text-on-flap before:bg-flap-sheen/40 after:bg-flap-hinge",
};

/**
 * An airport code as a departure board shows it: one split-flap tile per letter,
 * monospaced, with the hinge line across the middle. The letters flap in one
 * after the other when the row appears (not with reduced motion).
 */
export function FlapCode({
  code,
  tone = "plain",
  size = "md",
  muted = false,
  align = "start",
}: {
  code: string;
  tone?: FlapTone;
  size?: FlapSize;
  muted?: boolean;
  align?: "start" | "end";
}) {
  return (
    <span className={cn("flex", GAP[size], align === "end" && "justify-end", muted && "opacity-45")}>
      {[...code].map((letter, i) => (
        <span
          key={i}
          style={{ animationDelay: `${i * 55}ms` }}
          className={cn(
            "animate-flap-in relative grid shrink-0 place-items-center overflow-hidden border font-mono leading-none font-medium",
            // The hinge: a hairline across the middle, a shade lighter on the top half.
            "before:absolute before:inset-x-0 before:top-0 before:h-1/2",
            "after:absolute after:inset-x-0 after:top-1/2 after:h-px after:-translate-y-1/2",
            SIZE[size],
            muted ? "bg-surface-muted border-border text-muted after:bg-background/45" : TONE[tone],
          )}
        >
          <span className="relative">{letter}</span>
        </span>
      ))}
    </span>
  );
}

/**
 * Two codes in tiles with a small arrow between, for a route inside a line of
 * text or a heading. Visual only: the words are given to screen readers here.
 */
export function FlapRoute({
  from,
  to,
  back,
  tone = "ink",
  size = "sm",
  muted = false,
  className,
}: {
  from: string;
  to: string;
  /** A round trip: the code it comes back to. */
  back?: string | null;
  tone?: FlapTone;
  /** Cancelled or declined: dimmed. */
  muted?: boolean;
  size?: FlapSize;
  className?: string;
}) {
  const arrow = cn("text-muted shrink-0", size === "lg" ? "size-4 sm:size-5" : "size-3");
  return (
    <span className={cn("inline-flex items-center gap-1 align-middle sm:gap-2", className)}>
      <span className="sr-only">{back ? `${from} → ${to} → ${back}` : `${from} → ${to}`}</span>
      <span aria-hidden className="contents">
        <FlapCode code={from} tone={tone} size={size} muted={muted} />
        <ArrowRight className={arrow} strokeWidth={2} />
        <FlapCode code={to} tone={tone} size={size} muted={muted} />
        {back ? (
          <>
            <ArrowRight className={arrow} strokeWidth={2} />
            <FlapCode code={back} tone={tone} size={size} muted={muted} />
          </>
        ) : null}
      </span>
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
  tone = "plain",
  className,
}: {
  from: string;
  to: string;
  fromCity?: string | null;
  toCity?: string | null;
  duration?: string | null;
  /** A cancelled flight: dimmed. */
  muted?: boolean;
  tone?: FlapTone;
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
        <FlapCode code={from} tone={tone} muted={muted} align="start" />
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
        <FlapCode code={to} tone={tone} muted={muted} align="end" />
        {toCity ? <span className={city}>{toCity}</span> : null}
      </span>
    </span>
  );
}
