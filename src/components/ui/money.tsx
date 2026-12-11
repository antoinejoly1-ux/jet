import { cn } from "@/lib/utils";

/**
 * An amount the Mercury way: dollars at full size, cents smaller and raised.
 * « 1 774,66 $ » in French, "$1,774.66" in English. `round` drops the cents.
 */
export function Money({
  cents,
  currency = "CAD",
  locale,
  round = false,
  className,
}: {
  cents: number;
  currency?: "CAD" | "USD";
  locale: string;
  round?: boolean;
  className?: string;
}) {
  const tag = String(locale).startsWith("en") ? "en-CA" : "fr-CA";
  const parts = new Intl.NumberFormat(tag, {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: round ? 0 : 2,
    maximumFractionDigits: round ? 0 : 2,
  }).formatToParts(cents / 100);
  return (
    <span className={cn("tabular", className)}>
      {parts.map((p, i) =>
        p.type === "fraction" || p.type === "decimal" ? (
          <span key={i} className="align-[0.35em] text-[0.55em]">
            {p.value}
          </span>
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </span>
  );
}
