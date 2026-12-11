import type { Route } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * A segmented control of years, as links (works without script): Mercury's
 * grey track with the current year raised on a white pill.
 */
export function YearTabs({
  label,
  year,
  years,
  href,
}: {
  label: string;
  year: number;
  years: number[];
  href: (year: number) => string;
}) {
  return (
    <nav aria-label={label} className="bg-surface-muted inline-flex h-9 items-center rounded-full p-1">
      {years.map((y) => (
        <Link
          key={y}
          href={href(y) as Route}
          aria-current={y === year ? "page" : undefined}
          className={cn(
            "tabular flex h-7 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors",
            y === year ? "bg-surface text-text shadow-card" : "text-muted hover:text-text",
          )}
        >
          {y}
        </Link>
      ))}
    </nav>
  );
}
