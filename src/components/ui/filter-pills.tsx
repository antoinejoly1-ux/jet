import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A row of filter pills that are links (Mercury's Status · Type chips, Midday's
 * tabs): the chosen one filled, the others outlined. It scrolls sideways on a
 * phone instead of wrapping into a block.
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
    <nav aria-label={label} className={cn("-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}>
      <ul className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href as Route}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
                item.active
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border bg-surface text-muted hover:text-text hover:bg-surface-sunken",
              )}
            >
              {item.label}
              {item.count != null ? (
                <span className={cn("tabular", item.active ? "opacity-70" : "text-faint")}>{item.count}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
