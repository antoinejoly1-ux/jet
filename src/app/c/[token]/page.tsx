import { Clock3 } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LogoHorizontal } from "@/components/brand/logo";
import { ConfirmationSheet, ConfirmationSummary } from "@/components/confirmation/confirmation-sheet";
import { RouteLabel } from "@/components/flights/route-label";
import { LocaleToggle } from "@/components/shell/locale-toggle";
import { PageHeader } from "@/components/ui/page-header";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getSharedConfirmation } from "@/lib/services/confirmation";
import { NotFoundError } from "@/lib/services/errors";

const load = (token: string) =>
  getSharedConfirmation(db, token).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));

export async function generateMetadata({ params }: PageProps<"/c/[token]">): Promise<Metadata> {
  const c = await load((await params).token);
  const t = await getTranslations("confirmation");
  if (!c) return { title: t("expired.title") };
  const format = await getFormatter();
  const date = format.dateTime(c.departsAt, { day: "numeric", month: "long", timeZone: c.fromTimeZone });
  return { title: t("metaTitle", { from: c.from.city, to: c.to.city, date }) };
}

/** The portal's public frame: the wordmark and the language, nothing else to sign into. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="bg-background text-text min-h-dvh">
      <header className="border-border bg-surface border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <LogoHorizontal className="h-[18px] w-auto" title="Univair Management" />
          <LocaleToggle />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>
    </div>
  );
}

/**
 * A confirmation opened from the link an owner sent: the same sheet and summary as the owner's
 * page, inside the portal's public frame. No account needed; the signed link is the key.
 */
export default async function SharedConfirmationPage({ params }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const c = await load(token);
  const t = await getTranslations("confirmation");

  if (!c)
    return (
      <Frame>
        <div className="mx-auto flex max-w-sm flex-col items-center py-16 text-center">
          <span
            className="bg-surface-muted text-muted flex size-10 items-center justify-center rounded-full"
            aria-hidden
          >
            <Clock3 className="size-4" />
          </span>
          <h1 className="mt-4 text-[22px] leading-7 font-normal tracking-[-0.015em]">{t("expired.title")}</h1>
          <p className="text-muted mt-2 text-sm leading-relaxed">{t("expired.body")}</p>
        </div>
      </Frame>
    );

  const format = await getFormatter();
  const longDate = format.dateTime(c.departsAt, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: c.fromTimeZone,
  });
  return (
    <Frame>
      <PageHeader
        eyebrow={c.ownerName ? `${t("title")} · ${t("bookedBy", { name: c.ownerName })}` : t("title")}
        title={<RouteLabel from={c.from.icao} to={c.to.icao} codes={false} />}
        description={
          <span className="first-letter:uppercase">
            {longDate} · {c.registration}
          </span>
        }
      />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:order-last">
          <ConfirmationSummary
            c={c}
            phone={env.OPERATOR_PHONE}
            calendarHref={c.state === "confirmed" ? `/c/${token}/calendar` : null}
          />
        </aside>
        <ConfirmationSheet c={c} phone={env.OPERATOR_PHONE} />
      </div>
    </Frame>
  );
}
