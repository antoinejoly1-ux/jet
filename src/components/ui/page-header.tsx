import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The top of a page, as in Mercury: a 28 px regular title, an optional muted
 * line, and the page's actions on the right. `eyebrow` adds a small label
 * above the title; `hero` gives the dashboards' greeting a little more size.
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  hero = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  hero?: boolean;
}) {
  return (
    <header className="animate-rise mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="eyebrow mb-1.5 flex items-center gap-2">{eyebrow}</div> : null}
        <h1
          className={cn(
            "font-normal tracking-[-0.015em] text-balance",
            hero
              ? "text-[28px] leading-9 sm:text-[32px] sm:leading-10"
              : "text-[26px] leading-8 sm:text-[28px] sm:leading-9",
          )}
        >
          {title}
        </h1>
        {description ? <p className="text-muted mt-1.5 max-w-2xl text-sm leading-relaxed">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** The row of pill actions under a page title (Mercury's Send · Transfer · Deposit). */
export function ActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-6 flex flex-wrap items-center gap-2 sm:mb-8", className)}>{children}</div>;
}
