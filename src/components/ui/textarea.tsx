import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { fieldClass } from "./input";
import { Label } from "./label";

export function TextareaField({ label, id, ...props }: ComponentProps<"textarea"> & { label: string; id: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} rows={4} className={cn(fieldClass, "h-auto py-2.5")} {...props} />
    </div>
  );
}
