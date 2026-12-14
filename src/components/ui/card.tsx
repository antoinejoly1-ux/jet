import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A white panel with one hairline and a faint shadow, as in Mercury. */
export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("bg-surface border-border shadow-card rounded-xl border p-5 sm:p-6", className)}
      {...props}
    />
  );
}

/** A card's title: 15 px, medium, in the text colour. */
export function CardTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("text-[15px] leading-6 font-medium tracking-normal", className)} {...props} />;
}

/** The top row of a card: its title (and an optional line under it) with actions on the right. */
export function CardHeader({
  title,
  description,
  actions,
  className,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div className={cn("mb-4 flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <CardTitle id={id}>{title}</CardTitle>
        {description ? <p className="text-muted mt-0.5 text-[13px]">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
    </div>
  );
}
