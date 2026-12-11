import { ChevronLeft } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The pieces the back office's pages share, in the Mercury language: a back
 * link, a detail page's header, pill filters, a list laid out as a table, and
 * the centred column a form sits in.
 */

/** « ‹ Appareils »: the quiet way back to the list, above a detail page's title. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href as Route}
      className="text-muted hover:text-text -ml-1 inline-flex h-8 items-center gap-1 rounded-full pr-2 text-[13px] font-medium transition-colors"
    >
      <ChevronLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}

/**
 * A detail page's header (Mercury's account page): back link, an optional small
 * thumbnail, the name as a 28 px regular title with its badges, one muted line,
 * then the page's actions as a row of pills.
 */
export function DetailHeader({
  back,
  media,
  title,
  badges,
  meta,
  actions,
}: {
  back?: { href: string; label: string };
  media?: ReactNode;
  title: ReactNode;
  badges?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="animate-rise mb-6 sm:mb-8">
      {back ? (
        <div className="mb-3">
          <BackLink href={back.href}>{back.label}</BackLink>
        </div>
      ) : null}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          {media}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="min-w-0 text-[26px] leading-8 font-normal tracking-[-0.015em] break-words sm:text-[28px] sm:leading-9">
                {title}
              </h1>
              {badges ? <div className="flex flex-wrap items-center gap-1.5">{badges}</div> : null}
            </div>
            {meta ? <p className="text-muted mt-1 text-sm">{meta}</p> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div> : null}
      </div>
    </header>
  );
}

/** Pill tabs (Mercury's segmented control): one choice at a time, each a link. Scrolls sideways on a phone. */
export function FilterPills({
  label,
  items,
  className,
}: {
  label: string;
  items: { key: string; href: string; label: ReactNode; count?: number | null; current: boolean }[];
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn("-mx-4 max-w-[calc(100%+2rem)] overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}
    >
      <ul className="bg-surface-muted inline-flex items-center gap-0.5 rounded-full p-1">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href as Route}
              aria-current={item.current ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
                item.current ? "bg-surface text-text shadow-card" : "text-muted hover:text-text",
              )}
            >
              {item.label}
              {item.count != null ? (
                <span className={cn("tabular text-xs", item.current ? "text-muted" : "text-faint")}>{item.count}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A row of controls above a list: filters on the left, secondary actions on the right. */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-4 flex flex-wrap items-center gap-2 sm:gap-3", className)}>{children}</div>;
}

/**
 * A list set as a table (Midday, Quicken): a white card, a quiet header row,
 * 52 px rows with hairlines. Rows stay list items, so each is one thing that can
 * be found and acted on; under 768 px the columns stack into two-line rows.
 * `columns` is the CSS grid template shared by the header and every row.
 */
export function DataList({
  columns,
  head,
  children,
  label,
  className,
}: {
  columns: string;
  head: { label: ReactNode; numeric?: boolean; className?: string }[];
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn("bg-surface border-border shadow-card overflow-hidden rounded-xl border", className)}
      style={{ "--cols": columns } as CSSProperties}
    >
      <div
        aria-hidden
        className="bg-sidebar border-border text-muted hidden h-10 grid-cols-(--cols) items-center gap-4 border-b px-5 text-[12.5px] font-medium md:grid"
      >
        {head.map((h, i) => (
          <span key={i} className={cn("truncate", h.numeric && "text-right", h.className)}>
            {h.label}
          </span>
        ))}
      </div>
      <ul aria-label={label} className="divide-border divide-y">
        {children}
      </ul>
    </div>
  );
}

/** One row of a `DataList`. Give the row's main link `after:absolute after:inset-0` to make the whole row open it. */
export function DataRow({ className, ...props }: ComponentProps<"li">) {
  return (
    <li
      className={cn(
        "hover:bg-surface-sunken relative flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3.5 transition-colors sm:px-5 md:grid md:min-h-[52px] md:grid-cols-(--cols) md:gap-4 md:py-2",
        className,
      )}
      {...props}
    />
  );
}

/** A day or group label between `DataList` rows' groups, or above a list. */
export function GroupLabel({ className, ...props }: ComponentProps<"h2">) {
  return (
    <h2 className={cn("text-muted mb-2.5 text-[13px] font-medium first-letter:uppercase", className)} {...props} />
  );
}

/** A section of a page: a 17 px title (with an optional line), actions on the right, then its content. */
export function Section({
  id,
  title,
  description,
  actions,
  children,
  className,
}: {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-28", className)}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-[17px] leading-7 font-medium tracking-[-0.005em]">
            {title}
          </h2>
          {description ? <p className="text-muted max-w-2xl text-[13px] leading-relaxed">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Label/value pairs in a card, one per row with a hairline between (Mercury's account details). */
export function DetailList({
  items,
  className,
}: {
  items: { label: ReactNode; value: ReactNode }[];
  className?: string;
}) {
  return (
    <dl className={cn("divide-border divide-y text-sm", className)}>
      {items.map((item, i) => (
        <div key={i} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <dt className="text-muted shrink-0">{item.label}</dt>
          <dd className="min-w-0 text-right break-words">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The centred column a create/edit page sits in (Mercury's forms): ~640 px wide. */
export function FormPage({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[640px]">{children}</div>;
}

/** A group of fields in a card, with a title and an optional muted line. */
export function FormSection({
  title,
  description,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <fieldset className={cn("bg-surface border-border shadow-card min-w-0 rounded-xl border p-5 sm:p-6", className)}>
      {/* Floated so the legend sits inside the card like any title, not on its border. */}
      <legend className="float-left mb-5 w-full">
        <span className="block text-[15px] leading-6 font-medium">{title}</span>
        {description ? (
          <span className="text-muted mt-0.5 block text-[13px] leading-relaxed">{description}</span>
        ) : null}
      </legend>
      <div className="clear-both flex flex-col gap-5">{children}</div>
    </fieldset>
  );
}

/** Two fields side by side from 640 px. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">{children}</div>;
}

/**
 * The bottom of a form. Put the primary pill first (Enter submits the first
 * submit button): it shows on the right, the others to its left; on a phone
 * they stack full width, primary on top.
 */
export function FormActions({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 pt-1 sm:flex-row-reverse sm:items-center sm:justify-start [&>*]:w-full sm:[&>*]:w-auto">
      {children}
    </div>
  );
}
