import { cn } from "@/lib/utils";

/**
 * A day as a small calendar leaf, the month over the date, at the start of an
 * itinerary row. `pending` draws it dashed, for a request not yet confirmed.
 */
export function DateLeaf({
  month,
  day,
  pending = false,
  muted = false,
}: {
  month: string;
  day: string;
  pending?: boolean;
  /** A cancelled flight: the leaf steps back. */
  muted?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex w-11 shrink-0 flex-col items-center rounded-lg py-1.5 leading-none",
        pending ? "border-warning/50 text-warning border border-dashed" : "bg-surface-muted",
        muted && "opacity-60",
      )}
    >
      <span className={cn("text-[11px] font-medium", !pending && "text-muted")}>{month}</span>
      <span className="tabular mt-1 text-[17px] font-normal">{day}</span>
    </span>
  );
}
