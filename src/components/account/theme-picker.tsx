import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import { THEMES, type Theme } from "@/lib/theme";

/**
 * A miniature of the portal in each look: a rail, a hero band and two rows.
 * Raw colours on purpose: each swatch previews its own palette whatever the current theme.
 */
function Swatch({ theme }: { theme: Theme }) {
  const pane = (dark: boolean) => (
    <span className={cn("flex size-full", dark ? "bg-[#111113]" : "bg-[#ffffff]")}>
      <span className={cn("w-1/4 border-r", dark ? "border-[#2a2a30] bg-[#141416]" : "border-[#e7e7ec] bg-[#fbfbfc]")}>
        <span className="flex flex-col gap-1 p-1.5">
          <span className={cn("h-1 w-3/4 rounded-full", dark ? "bg-[#8593ff]" : "bg-[#5266eb]")} />
          <span className={cn("h-1 w-1/2 rounded-full", dark ? "bg-[#2a2a30]" : "bg-[#e7e7ec]")} />
          <span className={cn("h-1 w-2/3 rounded-full", dark ? "bg-[#2a2a30]" : "bg-[#e7e7ec]")} />
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-1.5 p-2">
        <span className={cn("h-1.5 w-1/2 rounded-full", dark ? "bg-[#ededf0]" : "bg-[#1b1b1f]")} />
        <span
          className={cn(
            "flex flex-1 flex-col justify-end gap-1 rounded-sm border p-1.5",
            dark ? "border-[#2a2a30] bg-[#18181b]" : "border-[#e7e7ec] bg-[#ffffff]",
          )}
        >
          <span className={cn("h-1 w-full rounded-full", dark ? "bg-[#8593ff]/50" : "bg-[#5266eb]/40")} />
          <span className={cn("h-1 w-2/3 rounded-full", dark ? "bg-[#232327]" : "bg-[#f3f3f6]")} />
        </span>
      </span>
    </span>
  );
  return (
    <span className="border-border relative block aspect-[16/10] overflow-hidden rounded-lg border" aria-hidden>
      {theme === "system" ? (
        <span className="flex size-full">
          <span className="w-1/2 overflow-hidden">
            <span className="block h-full w-[200%]">{pane(true)}</span>
          </span>
          <span className="w-1/2 overflow-hidden">
            <span className="-ml-[100%] block h-full w-[200%]">{pane(false)}</span>
          </span>
        </span>
      ) : (
        pane(theme === "dark")
      )}
    </span>
  );
}

/** Three visual choices; each is a submit button, so it works before any script loads. */
export async function ThemePicker({ current, action }: { current: Theme; action: (d: FormData) => Promise<void> }) {
  const t = await getTranslations("account.themes");
  return (
    <form action={action} className="grid grid-cols-3 gap-3 sm:gap-4">
      {THEMES.map((theme) => {
        const on = theme === current;
        return (
          <button
            key={theme}
            type="submit"
            name="theme"
            value={theme}
            aria-pressed={on}
            className={cn(
              "group flex flex-col gap-2.5 rounded-xl p-1.5 text-left transition-colors",
              on ? "ring-accent bg-accent-soft ring-2" : "hover:bg-surface-sunken",
            )}
          >
            <Swatch theme={theme} />
            <span className="flex items-start justify-between gap-2 px-1 pb-1">
              <span>
                <span className="block text-sm font-medium">{t(`${theme}.label`)}</span>
                <span className="text-muted hidden text-xs sm:block">{t(`${theme}.hint`)}</span>
              </span>
              {on ? <Check className="text-accent mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden /> : null}
            </span>
          </button>
        );
      })}
    </form>
  );
}
