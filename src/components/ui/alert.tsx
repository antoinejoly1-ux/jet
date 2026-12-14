import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Alert({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "danger" | "success";
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "rounded-lg px-3.5 py-2.5 text-sm",
        tone === "danger" && "bg-danger/10 text-danger",
        tone === "success" && "bg-success/10 text-success",
        tone === "neutral" && "bg-surface-muted text-text",
      )}
    >
      {children}
    </div>
  );
}
