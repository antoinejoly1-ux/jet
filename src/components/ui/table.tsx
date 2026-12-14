import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Tables as in Mercury and Midday: a white card, a quiet header row, hairlines
 * between rows, a light tint on hover, numbers right-aligned in tabular figures.
 * Wrap in <TableCard> for the card; on phones the card scrolls sideways.
 */
export function TableCard({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("bg-surface border-border shadow-card overflow-x-auto rounded-xl border", className)}
      {...props}
    />
  );
}

export function Table({ className, ...props }: ComponentProps<"table">) {
  return <table className={cn("w-full border-collapse text-left text-sm", className)} {...props} />;
}

export function THead({ className, ...props }: ComponentProps<"thead">) {
  return <thead className={cn("bg-sidebar", className)} {...props} />;
}

export function TH({ className, numeric = false, ...props }: ComponentProps<"th"> & { numeric?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        "border-border text-muted h-10 border-b px-4 text-[12.5px] font-medium whitespace-nowrap first:pl-5 last:pr-5",
        numeric && "text-right",
        className,
      )}
      {...props}
    />
  );
}

export function TR({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      className={cn("border-border hover:bg-surface-sunken border-b transition-colors last:border-b-0", className)}
      {...props}
    />
  );
}

export function TD({ className, numeric = false, ...props }: ComponentProps<"td"> & { numeric?: boolean }) {
  return (
    <td
      className={cn("h-12 px-4 align-middle first:pl-5 last:pr-5", numeric && "tabular text-right", className)}
      {...props}
    />
  );
}
