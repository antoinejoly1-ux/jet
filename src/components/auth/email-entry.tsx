"use client";

import { useTranslations } from "next-intl";
import type { ReactNode, Ref } from "react";
import { AnimatedIcon } from "@/components/animated-icons/AnimatedIcon";

/** The two-tone title of sign-in and sign-up: a quiet first line, a strong second. */
export function AuthHeading({ lead, strong }: { lead: string; strong: string }) {
  return (
    <h1 className="mb-7 text-[30px] leading-[1.15] font-normal tracking-[-0.015em] text-balance sm:text-[34px]">
      <span className="text-muted block">{lead}</span>
      <span className="block">{strong}</span>
    </h1>
  );
}

/** "or", between the providers and email. */
export function OrDivider() {
  const t = useTranslations("auth");
  return (
    <div className="text-muted flex items-center gap-3 text-xs">
      <span className="bg-border h-px flex-1" />
      {t("or")}
      <span className="bg-border h-px flex-1" />
    </div>
  );
}

/**
 * Email, the second way in: a quiet button that opens into an address field with an arrow
 * inside it. Once the address is in, the arrow goes and the next fields appear below.
 */
export function EmailEntry({
  open,
  onOpen,
  value,
  onChange,
  inputRef,
  arrow,
  hint,
}: {
  open: boolean;
  onOpen: () => void;
  value: string;
  onChange: (email: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  /** Shown while the address is the only thing asked. */
  arrow: boolean;
  /** What comes after the address, under the field: when email is the only way in, it says so plainly. */
  hint?: string;
}) {
  const t = useTranslations("auth");
  if (!open)
    return (
      <button
        type="button"
        onClick={onOpen}
        className="ai-trigger border-border bg-surface hover:bg-surface-muted focus-visible:ring-accent flex h-12 w-full items-center justify-center gap-3 rounded-xl border text-[15px] font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <AnimatedIcon name="mail" size={18} />
        {t("continueWithEmail")}
      </button>
    );
  const field = (
    <div className="border-accent bg-surface ring-accent/20 flex h-12 items-center gap-2.5 rounded-xl border pr-1.5 pl-3.5 ring-4 transition-shadow">
      <AnimatedIcon name="mail" size={18} className="text-muted shrink-0" />
      <label htmlFor="email" className="sr-only">
        {t("email")}
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("emailPlaceholder")}
        className="placeholder:text-faint min-w-0 flex-1 bg-transparent text-[15px] outline-none focus-visible:outline-none"
      />
      {arrow ? (
        <button
          type="submit"
          aria-label={t("continue")}
          className="accent-fill grid size-9 shrink-0 place-items-center rounded-lg transition-[filter] hover:brightness-105"
        >
          <svg viewBox="0 0 24 24" aria-hidden className="size-[18px]" fill="none" stroke="currentColor">
            <path d="M5 12h14M13 6l6 6-6 6" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ) : null}
    </div>
  );
  if (!hint) return field;
  return (
    <div className="flex flex-col gap-2.5">
      {field}
      <p className="text-muted px-1 text-[13px] leading-relaxed">{hint}</p>
    </div>
  );
}

/** The small print under the buttons, centred like the rest of the column's footnotes. */
export function FinePrint({ children }: { children: ReactNode }) {
  return <div className="text-muted mt-6 space-y-3 text-center text-xs leading-relaxed text-pretty">{children}</div>;
}
