import { getLocale, getTranslations } from "next-intl/server";
import { switchLocaleAction } from "@/app/actions/locale";
import { lang } from "@/lib/locale";
import { cn } from "@/lib/utils";

/** EN | FR, always at hand in the top bar and on the sign-in screens. */
export async function LocaleToggle({ className }: { className?: string }) {
  const current = lang(await getLocale());
  const t = await getTranslations("localeToggle");
  return (
    <form
      action={switchLocaleAction}
      aria-label={t("label")}
      className={cn("border-border flex h-8 items-center rounded-md border p-0.5", className)}
    >
      {(["en", "fr"] as const).map((l) => (
        <button
          key={l}
          type="submit"
          name="locale"
          value={l}
          aria-pressed={current === l}
          aria-label={t(l)}
          className={cn(
            "h-full rounded-sm px-2 text-[11px] font-semibold tracking-wide uppercase transition-colors",
            current === l ? "bg-surface-muted text-text" : "text-muted hover:text-text",
          )}
        >
          {l}
        </button>
      ))}
    </form>
  );
}
