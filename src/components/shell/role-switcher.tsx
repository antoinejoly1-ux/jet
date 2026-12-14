"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Persona = { key: string; group: "owners" | "team" };

/** Each accent as it shows on the dark theme, for its swatch (brand candidates, not UI colours). */
const SWATCH: Record<string, string> = {
  lime: "#c2f95c",
  blue: "#4f9dff",
  gold: "#d4b26a",
  orange: "#ff8a3d",
  white: "#f2f2f4",
  indigo: "#8593ff",
};

/** Repaints the page in an accent right away and keeps it for the next visits. */
function applyAccent(next: string) {
  document.documentElement.dataset.accent = next;
  document.cookie = `accent=${next}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * A pill floating over every screen, for the one person allowed to switch:
 * it says whose portal is on screen and opens the list of roles to jump to.
 */
export function RoleSwitcher({
  personas,
  current,
  viewerName,
  originName,
  accents,
  accent: initialAccent,
}: {
  personas: Persona[];
  accents: string[];
  accent: string;
  /** The persona on screen, or null on one's own account. */
  current: string | null;
  viewerName: string;
  originName: string;
}) {
  const t = useTranslations("switcher");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [accent, setAccent] = useState(initialAccent);

  function pickAccent(next: string) {
    setAccent(next);
    applyAccent(next);
  }
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function go(path: "assume" | "return", persona?: string) {
    setPending(persona ?? "me");
    setFailed(false);
    const res = await fetch(`/api/auth/switcher/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(persona ? { persona } : {}),
    }).catch(() => null);
    if (!res?.ok) {
      setPending(null);
      setFailed(true);
      return;
    }
    const { redirect } = (await res.json()) as { redirect: string };
    // A full load: every layout, cookie and permission now belongs to the new account.
    window.location.assign(redirect);
  }

  const item =
    "hover:bg-surface-muted flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left disabled:opacity-60";

  return (
    <div
      ref={ref}
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 lg:bottom-5"
    >
      {open ? (
        <div
          role="menu"
          aria-label={t("title")}
          className="border-border bg-surface shadow-float absolute bottom-full left-1/2 mb-2 max-h-[70vh] w-[min(20rem,calc(100vw-2rem))] -translate-x-1/2 overflow-y-auto rounded-xl border p-1.5"
        >
          <div className="border-border border-b px-3 pt-2 pb-3">
            <p className="text-muted text-xs">{t("accent")}</p>
            <div role="radiogroup" aria-label={t("accent")} className="mt-2 flex gap-2">
              {accents.map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={accent === a}
                  aria-label={t(`accents.${a}`)}
                  title={t(`accents.${a}`)}
                  onClick={() => pickAccent(a)}
                  className="ring-offset-surface aria-checked:ring-text size-7 rounded-md ring-offset-2 aria-checked:ring-2"
                  style={{ background: SWATCH[a] }}
                />
              ))}
            </div>
            <p className="text-muted mt-1.5 text-[11px]">{t(`accents.${accent}`)}</p>
          </div>
          <p className="text-muted px-3 pt-2 pb-1 text-xs">{t("title")}</p>
          {(["owners", "team"] as const).map((group) => (
            <div key={group} className="py-1">
              <p className="text-muted px-3 py-1 text-[11px] font-medium">{t(`groups.${group}`)}</p>
              {personas
                .filter((p) => p.group === group)
                .map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current === p.key}
                    disabled={pending !== null}
                    onClick={() => (current === p.key ? setOpen(false) : go("assume", p.key))}
                    className={item}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        current === p.key ? "bg-accent" : "bg-border",
                      )}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {t(`roles.${p.key}`)}
                        {pending === p.key ? <span className="text-muted font-normal"> · {t("opening")}</span> : null}
                      </span>
                      <span className="text-muted block text-xs">{t(`hints.${p.key}`)}</span>
                    </span>
                  </button>
                ))}
            </div>
          ))}
          <div className="border-border mt-1 border-t pt-1">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={current === null}
              disabled={pending !== null || current === null}
              onClick={() => go("return")}
              className={item}
            >
              <span
                aria-hidden
                className={cn("mt-1.5 size-2 shrink-0 rounded-full", current === null ? "bg-accent" : "bg-border")}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{t("me")}</span>
                <span className="text-muted block truncate text-xs">{originName}</span>
              </span>
            </button>
          </div>
          {failed ? (
            <p role="alert" className="text-danger px-3 py-2 text-xs">
              {t("failed")}
            </p>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="bg-text text-surface shadow-float flex h-10 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-lg pr-3.5 pl-3 text-[13px] whitespace-nowrap"
      >
        <span aria-hidden className="bg-accent size-2 shrink-0 rounded-full" />
        <span className="opacity-70">{t("viewing")}</span>
        <span className="truncate font-medium">
          {current ? t(`roles.${current}`) : t("me")} · {viewerName}
        </span>
        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 shrink-0 opacity-70">
          <path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
