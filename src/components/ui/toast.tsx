"use client";

import { CheckCircle2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A confirmation after an action. Clears its flash cookie, then goes by itself.
 *
 * - `toast` (default): a quiet line at the bottom of the screen, for everyday saves.
 * - `confirm`: a small card in the middle of the page with a check that draws itself,
 *   for decisive actions (a report approved, an invoice issued) that deserve a clear "done".
 *
 * Either way it is a polite live region: the region is in the page before its words,
 * so screen readers announce the message. Escape or a click dismisses it early.
 */
export function Toast({
  id,
  message,
  closeLabel,
  variant = "toast",
}: {
  id: string;
  message: string;
  closeLabel: string;
  variant?: "toast" | "confirm";
}) {
  const [phase, setPhase] = useState<"in" | "out" | "gone">("in");
  // Filled in after the first paint, so the live region exists before the message arrives.
  const [text, setText] = useState("");
  const leave = useCallback(() => setPhase((p) => (p === "in" ? "out" : p)), []);

  useEffect(() => {
    document.cookie = "flash=; path=/; max-age=0; samesite=lax";
    const fill = requestAnimationFrame(() => setText(message));
    const timer = setTimeout(leave, variant === "confirm" ? 2400 : 5000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(fill);
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [id, message, variant, leave]);

  if (phase === "gone") return null;
  const onAnimationEnd = () => {
    if (phase === "out") setPhase("gone");
  };

  if (variant === "confirm") {
    return (
      // Centred over the page's column (beside the sidebar on a desktop); only the card takes clicks.
      <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-6 lg:pl-[248px]">
        <div
          role="status"
          onClick={leave}
          onAnimationEnd={onAnimationEnd}
          className={cn(
            "bg-surface border-border shadow-float pointer-events-auto flex w-full max-w-[280px] cursor-default flex-col items-center gap-3 rounded-2xl border px-6 pt-7 pb-6 text-center",
            phase === "out" ? "animate-confirm-out" : "animate-confirm-in",
          )}
        >
          <span className="bg-success/12 flex size-14 items-center justify-center rounded-full" aria-hidden>
            <svg viewBox="0 0 24 24" className="size-7" fill="none">
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                className="stroke-success animate-check-draw"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
              />
            </svg>
          </span>
          <p className="text-[15px] leading-6 font-medium text-balance">{text}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      onAnimationEnd={onAnimationEnd}
      className={cn(
        "border-border bg-surface shadow-float fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-md items-center gap-3 rounded-lg border py-2 pr-2 pl-4 text-sm lg:bottom-8",
        phase === "out" ? "animate-confirm-out" : "animate-rise",
      )}
    >
      <CheckCircle2 className="text-success size-5 shrink-0" strokeWidth={1.5} aria-hidden />
      <span className="flex-1">{text}</span>
      <button
        type="button"
        onClick={leave}
        aria-label={closeLabel}
        className="text-muted hover:text-text hover:bg-surface-muted flex size-9 items-center justify-center rounded-full"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
