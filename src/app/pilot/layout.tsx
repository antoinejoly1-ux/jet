import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LogoHorizontal } from "@/components/brand/logo";
import { NotificationBell } from "@/components/shell/bell";
import { UserMenu } from "@/components/shell/user-menu";
import { LocaleToggle } from "@/components/shell/locale-toggle";
import { Toast } from "@/components/ui/toast";
import { requirePilot } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { readFlash } from "@/lib/flash";
import { unreadNotificationCount } from "@/lib/services/notification-center";

/**
 * The pilot's side: one column made for a phone on the ramp. Flights to
 * report and the reports sent, nothing about owners or money.
 */
export default async function PilotLayout({ children }: { children: ReactNode }) {
  const viewer = await requirePilot();
  const t = await getTranslations("pilot");
  const tToast = await getTranslations("toasts");
  const [toast, unread] = await Promise.all([readFlash(), unreadNotificationCount(db, viewer)]);
  return (
    <div className="bg-background min-h-dvh">
      <header className="border-border bg-background/85 sticky top-0 z-30 border-b backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-2xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/pilot"
            aria-label="Univair Management"
            className="text-text flex min-w-0 items-center gap-2.5 transition-opacity duration-200 ease-out hover:opacity-70"
          >
            <LogoHorizontal title="Univair" className="h-[17px] w-auto" />
            <span aria-hidden className="text-faint border-border truncate border-l pl-2.5 text-[12px]">
              {t("side")}
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <LocaleToggle />
            {/* A report sent back arrives here too, not only on the list. */}
            <NotificationBell side="pilot" unread={unread} />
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
