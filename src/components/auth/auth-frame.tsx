import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { LogoHorizontal } from "@/components/brand/logo";
import { env } from "@/lib/env";
import { team } from "@/lib/imagery";
import { AuthPhoto } from "./auth-backdrop";
import { LocaleToggle } from "@/components/shell/locale-toggle";
import { formatPhone, telHref } from "@/lib/phone";

/**
 * Sign-in, sign-up and every account screen. On a desktop, the photographs fill a rounded
 * panel on the left and the form sits on the right; on a phone, they become a banner across
 * the top. The team's faces and number sit in the bottom corner. Follows the chosen theme.
 */
export async function AuthFrame({ children, corner }: { children: ReactNode; corner?: ReactNode }) {
  const t = await getTranslations("authFrame");
  const phone = env.OPERATOR_PHONE;
  return (
    <div className="bg-surface text-text min-h-dvh lg:grid lg:grid-cols-[minmax(0,54fr)_minmax(0,46fr)]">
      <AuthPhoto />
      <div className="flex min-h-[calc(100dvh-248px)] flex-col sm:min-h-[calc(100dvh-300px)] lg:min-h-dvh">
        <header className="flex min-h-11 items-center justify-between gap-3 px-5 pt-6 sm:px-10 lg:pt-8">
          <Link href="/" className="text-text -m-1 inline-flex items-center p-1">
            <LogoHorizontal className="h-[17px] w-auto sm:h-[19px]" title="Univair Management" />
          </Link>
          <div className="flex items-center gap-2">
            <span className="border-border text-muted hidden rounded-full border px-3 py-1.5 text-xs font-medium min-[380px]:inline">
              {t("pill")}
            </span>
            <LocaleToggle />
            {corner}
          </div>
        </header>
        <main id="main" className="flex flex-1 justify-center px-5 pt-14 pb-12 sm:px-10 lg:pt-[max(6rem,15vh)]">
          <div className="animate-rise w-full max-w-[400px]">{children}</div>
        </main>
        <footer className="text-muted flex flex-col-reverse items-center gap-4 px-5 pb-6 text-xs sm:flex-row sm:justify-between sm:px-10 lg:pb-8">
          <p className="text-center sm:text-left">{t("footer")}</p>
          {phone ? (
            <a
              href={telHref(phone)}
              className="group pebble hover:text-text inline-flex items-center gap-2.5 rounded-full py-1.5 pr-4 pl-1.5 transition-colors"
            >
              <span className="flex -space-x-2" aria-hidden>
                {team.slice(0, 3).map((person) => (
                  <Image
                    key={person.key}
                    src={person.photo}
                    alt=""
                    width={28}
                    height={28}
                    className="ring-surface size-7 rounded-full object-cover ring-2"
                  />
                ))}
              </span>
              <span className="leading-tight">
                <span className="text-text block text-[13px] font-medium">{t("callTeam")}</span>
                <span className="tabular">{formatPhone(phone, await getLocale())}</span>
              </span>
            </a>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
