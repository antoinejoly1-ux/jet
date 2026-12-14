import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Text fields: white, an outline that holds 3:1 against the field, 8 px corners and a soft accent ring on focus. */
export const fieldClass =
  "border-input-border bg-surface text-text placeholder:text-faint shadow-card h-10 w-full rounded-lg border px-3 text-base transition-[border-color,box-shadow] focus-visible:border-accent focus-visible:ring-[3px] focus-visible:ring-accent/15 focus-visible:outline-none sm:text-sm aria-[invalid=true]:border-danger disabled:opacity-60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldClass, className)} {...props} />;
}
