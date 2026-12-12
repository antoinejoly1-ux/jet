import { Fragment } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { switchLocaleAction } from "@/app/actions/locale";
import { lang } from "@/lib/locale";
import { cn } from "@/lib/utils";

/**
 * EN / FR, always at hand in the top bar and on the sign-in screens: the language in use in the
 * accent, the other one muted, no pill around either.
 */
export async function LocaleToggle({ className }: { className?: string }) {
  const current = lang(await getLocale());
  const t = await getTranslations("localeToggle");
  return (
    <form action={switchLocaleAction} aria-label={t("label")} className={cn("flex h-9 items-center", className)}>
      {(["en", "fr"] as const).map((l, i) => (
        <Fragment key={l}>
          {i > 0 ? (
            <span aria-hidden className="text-faint text-[11px]">
              /
            </span>
          ) : null}
          <button
            type="submit"
            name="locale"
            value={l}
            aria-pressed={current === l}
            aria-label={t(l)}
            className={cn(
              "press h-7 rounded-full px-1.5 text-[11px] font-semibold tracking-wide uppercase",
              current === l ? "text-accent" : "text-muted hover:text-text",
            )}
          >
            {l}
          </button>
        </Fragment>
      ))}
    </form>
  );
}
