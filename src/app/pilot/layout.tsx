import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Star } from "@/components/brand/logo";
import { UserMenu } from "@/components/shell/user-menu";
import { LocaleToggle } from "@/components/shell/locale-toggle";
import { Toast } from "@/components/ui/toast";
import { requirePilot } from "@/lib/auth/session";
import { readFlash } from "@/lib/flash";

/**
 * The pilot's side: one column made for a phone on the ramp. Flights to
 * report and the reports sent, nothing about owners or money.
 */
export default async function PilotLayout({ children }: { children: ReactNode }) {
  const viewer = await requirePilot();
  const t = await getTranslations("pilot");
  const tToast = await getTranslations("toasts");
  const toast = await readFlash();
  return (
    <div className="bg-background min-h-dvh">
      <header className="border-border bg-background/85 sticky top-0 z-30 border-b backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-2xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/pilot" aria-label="Univair Management" className="text-text flex min-w-0 items-center gap-2.5">
            <span aria-hidden className="bg-text text-background grid size-7 shrink-0 place-items-center rounded-lg">
              <Star className="h-3 w-auto" />
            </span>
            <span aria-hidden className="flex min-w-0 flex-col leading-tight">
              <span className="font-brand truncate text-[14px] font-medium tracking-[0.18em] uppercase">Univair</span>
              <span className="text-faint truncate text-[11px]">{t("side")}</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <LocaleToggle />
            <UserMenu name={viewer.name} email={viewer.email} image={viewer.image} settings={false} />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-2xl px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        {children}
      </main>
      {toast ? <Toast id={toast} message={tToast(toast)} closeLabel={tToast("close")} /> : null}
    </div>
  );
}
