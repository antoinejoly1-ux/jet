import Link from "next/link";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { LogoHorizontal } from "@/components/brand/logo";
import { env } from "@/lib/env";
import { AuthPhoto } from "./auth-backdrop";
import { LocaleToggle } from "@/components/shell/locale-toggle";
import { formatPhone, telHref } from "@/lib/phone";

/**
 * Sign-in, sign-up and every account screen: the form on the left on a plain
 * surface, the screen's photograph in a rounded panel on the right on a
 * desktop. Phones show the form only. Follows the chosen theme.
 */
export async function AuthFrame({ children, corner }: { children: ReactNode; corner?: ReactNode }) {
  const t = await getTranslations("authFrame");
  const phone = env.OPERATOR_PHONE;
  return (
    <div className="bg-surface text-text min-h-dvh lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-h-dvh flex-col px-5 py-5 sm:px-10 lg:px-14 xl:px-20">
        <header className="flex min-h-11 items-center justify-between gap-4">
          <Link href="/" className="text-text -m-1 inline-flex items-center p-1">
            <LogoHorizontal className="h-[18px] w-auto" title="Univair Management" />
          </Link>
          <div className="flex items-center gap-3">
            <LocaleToggle />
            {corner}
          </div>
        </header>
        <main id="main" className="flex flex-1 items-center py-12">
          <div className="animate-rise mx-auto w-full max-w-[380px]">{children}</div>
        </main>
        <footer className="text-muted flex flex-col gap-2 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>{t("footer")}</p>
          <p className="flex items-center gap-4">
            {phone ? (
              <a href={telHref(phone)} className="hover:text-text -my-3.5 inline-block py-3.5 whitespace-nowrap">
                {t("help", { phone: formatPhone(phone, await getLocale()) })}
              </a>
            ) : null}
            <Link href="/privacy" className="hover:text-text -my-3.5 inline-block py-3.5 whitespace-nowrap">
              {t("privacy")}
            </Link>
          </p>
        </footer>
      </div>
      <AuthPhoto />
    </div>
  );
}
