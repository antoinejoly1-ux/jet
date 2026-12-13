import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { getFormatter, getTranslations } from "next-intl/server";
import { LiveDot } from "@/components/ui/live-dot";
import { scenes, type Scene } from "@/lib/imagery";
import type { ConfirmationDoc, ConfirmationState } from "@/lib/services/confirmation";
import { cn } from "@/lib/utils";
import { ShareLinkButton } from "./share-link-button";

/** A photograph for each moment of the trip: the stairs before, the window during, the toast after. */
const SCENE: Record<ConfirmationState, Scene> = {
  confirmed: "boarding",
  in_air: "cabinWindow",
  flown: "toast",
  cancelled: "rampDusk",
};

/**
 * The top of a confirmation, like the photographs beside sign-in: one large line that speaks to
 * the traveller, the two cities under it, then the day and time. The state sits in the top-left
 * corner and the private link in the top-right. Dark over the photo in either theme.
 */
export async function ConfirmationHero({
  c,
  name,
  shareUrl,
}: {
  c: ConfirmationDoc;
  /** The owner's first name; passengers get the line without it. */
  name?: string;
  /** The owner's link to send; on the passenger's page, the page itself. */
  shareUrl?: string;
}) {
  const t = await getTranslations("confirmation");
  const format = await getFormatter();
  const cancelled = c.state === "cancelled";
  const heading =
    c.state === "confirmed"
      ? name
        ? t("hero.confirmed", { name })
        : t("hero.confirmedAnon")
      : c.state === "flown"
        ? t("hero.flown", { city: c.to.city })
        : t(`hero.${c.state}`);
  const when = format.dateTime(c.departsAt, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: c.fromTimeZone,
  });

  return (
    <section
      aria-labelledby="confirmation-hero"
      className="theme-dark relative isolate mb-5 flex min-h-[440px] flex-col overflow-hidden rounded-2xl sm:min-h-[460px] lg:mb-6 lg:min-h-[500px]"
    >
      <Image
        src={scenes[SCENE[c.state]]}
        alt=""
        fill
        priority
        sizes="(min-width: 1024px) 1200px, 100vw"
        placeholder="blur"
        className={cn("animate-ken-burns -z-10 object-cover", cancelled && "grayscale")}
      />
      {/* Darker at the top for the corner controls, and at the foot for the words. */}
      <div className="absolute inset-x-0 top-0 -z-10 h-32 bg-gradient-to-b from-black/50 to-transparent" aria-hidden />
      <div
        className="absolute inset-x-0 bottom-0 -z-10 h-[85%] bg-gradient-to-t from-black/85 via-black/45 to-transparent"
        aria-hidden
      />

      {/* On a wide panel the words sit left: shade that side so they read over a bright sky. */}
      <div
        className="absolute inset-y-0 left-0 -z-10 hidden w-2/3 bg-gradient-to-r from-black/45 to-transparent sm:block"
        aria-hidden
      />
      <div className="flex items-center justify-between gap-3 p-4 sm:p-6 lg:p-8">
        <span className="border-glass-line inline-flex h-9 items-center gap-2 rounded-lg border bg-white/10 px-3.5 text-[13px] font-medium text-white backdrop-blur-md">
          {c.state === "in_air" ? <LiveDot className="size-2" /> : null}
          {t(`state.${c.state}`)}
          <span className="hidden text-white/50 min-[420px]:inline" aria-hidden>
            ·
          </span>
          <span className="tabular hidden whitespace-nowrap text-white/80 min-[420px]:inline">{c.code}</span>
        </span>
        {cancelled ? null : (
          <ShareLinkButton url={shareUrl} title={t("metaTitle", { from: c.from.city, to: c.to.city, date: when })} />
        )}
      </div>

      <div className="animate-rise mt-auto max-w-3xl p-5 pt-0 text-white sm:p-8 sm:pt-0 lg:p-12 lg:pt-0">
        <p className="text-[13px] font-medium tracking-[0.02em] text-white/70">{t("title")}</p>
        <h1
          id="confirmation-hero"
          className="mt-2 text-[40px] leading-[1.05] font-normal tracking-[-0.03em] text-balance sm:text-[56px] lg:text-[72px]"
        >
          {heading}
        </h1>
        <p
          className={cn(
            "mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[22px] leading-tight tracking-[-0.015em] sm:text-[28px]",
            cancelled && "line-through decoration-white/50",
          )}
        >
          <span>{c.from.city}</span>
          <ArrowRight className="size-5 shrink-0 text-white/60 sm:size-6" aria-label="→" />
          <span>{c.to.city}</span>
        </p>
        <p className="tabular mt-2 text-[15px] text-white/75 first-letter:uppercase sm:text-base">{when}</p>
      </div>
    </section>
  );
}
