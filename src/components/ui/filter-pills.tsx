import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Filter tabs that are links, drawn as the reference pill nav: a dark rail with
 * the chosen one in the lime pill. It scrolls sideways
 * on a phone instead of wrapping into a block.
 */
export function FilterPills({
  label,
  items,
  className,
}: {
  /** What the row filters, for screen readers (« Filtres »). */
  label: string;
  items: { href: string; label: ReactNode; count?: number; active: boolean }[];
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn("-mx-4 max-w-[calc(100%+2rem)] overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}
    >
      <ul className="track">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href as Route}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-colors",
                item.active ? "accent-fill font-semibold" : "text-muted hover:text-text",
              )}
            >
              {item.label}
              {item.count != null ? (
                <span className={cn("tabular text-xs", item.active ? "text-on-accent/70" : "text-muted")}>
                  {item.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
