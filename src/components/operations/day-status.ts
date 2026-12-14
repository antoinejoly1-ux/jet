import type { DayStatus } from "@/lib/availability-days";

/**
 * How a day of the aircraft reads, everywhere it is drawn (Home's fortnight,
 * the Calendrier month, the admin aircraft page): soft tinted bars, the text
 * in the same hue. Free is green, yours is the accent, booked is grey,
 * maintenance is amber.
 */
export const DAY_FILL: Record<DayStatus, string> = {
  free: "bg-success/14 text-success",
  mine: "bg-accent/20 text-accent",
  booked: "bg-muted/16 text-muted",
  maintenance: "bg-warning/18 text-warning",
};

/** The solid version of the same hue, for a small dot or a legend swatch. */
export const DAY_DOT: Record<DayStatus, string> = {
  free: "bg-success/70",
  mine: "bg-accent",
  booked: "bg-muted/50",
  maintenance: "bg-warning/80",
};

/** A taken day's bar on the month calendar: a thin solid line on phones, a soft tinted block from `sm` up. */
export const DAY_BAR: Record<Exclude<DayStatus, "free">, string> = {
  mine: "bg-accent sm:bg-accent/20",
  booked: "bg-muted/50 sm:bg-muted/16",
  maintenance: "bg-warning/80 sm:bg-warning/18",
};
