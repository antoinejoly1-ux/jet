import { cn } from "@/lib/utils";

/**
 * A dot that blinks (full to a quarter and back, once a second): something here is live. Only its
 * opacity moves, so it stays inside its own box and nothing around it can crop it.
 */
export function LiveDot({ tone = "live", className }: { tone?: "live" | "bronze" | "muted"; className?: string }) {
  const color = tone === "live" ? "bg-live" : tone === "bronze" ? "bg-bronze" : "bg-muted";
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-2.5 shrink-0 rounded-full",
        color,
        tone !== "muted" && "motion-safe:animate-live-blink",
        className,
      )}
    />
  );
}
