import { ArrowRight } from "lucide-react";
import { FlapCode, type FlapTone } from "@/components/flights/route-codes";
import { getFormatter, getTranslations } from "next-intl/server";
import { travelCode } from "@/lib/airport-code";
import type { ConfirmationDoc } from "@/lib/services/confirmation";
import { cn } from "@/lib/utils";
import { ConfirmationBadge } from "./confirmation-sheet";
import { ShareLinkButton } from "./share-link-button";

/**
 * The top of a confirmation: one large line for the traveller, the two cities with the codes
 * on their bag tags, then the day and time. The state on the left and the private link on the
 * right, above it. Plain type on the page, like the rest of the portal.
 */
export async function ConfirmationHero({
  c,
  shareUrl,
}: {
  c: ConfirmationDoc;
  /** The owner's link to send; on the passenger's page, the page itself. */
  shareUrl?: string;
}) {
  const t = await getTranslations("confirmation");
  const format = await getFormatter();
  const cancelled = c.state === "cancelled";
  // Same tiles as the itinerary below: lime while the flight is ahead or in the air.
  const tone = c.state === "confirmed" || c.state === "in_air" ? "lime" : "ink";
  const heading = c.state === "flown" ? t("hero.flown", { city: c.to.city }) : t(`hero.${c.state}`);
  const when = format.dateTime(c.departsAt, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: c.fromTimeZone,
  });

  return (
    <header className="animate-rise mb-6 sm:mb-8 lg:mb-10">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ConfirmationBadge state={c.state} />
          <span className="text-muted tabular truncate text-[13px]">{c.code}</span>
        </div>
        {cancelled ? null : (
          <ShareLinkButton url={shareUrl} title={t("metaTitle", { from: c.from.city, to: c.to.city, date: when })} />
        )}
      </div>
      <h1 className="mt-6 text-[36px] leading-[1.08] font-normal tracking-[-0.03em] text-balance sm:mt-8 sm:text-[52px] lg:text-[64px]">
        {heading}
      </h1>
      <p
        className={cn(
          "mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[20px] leading-tight tracking-[-0.015em] sm:mt-5 sm:gap-x-3 sm:text-[26px]",
          cancelled && "text-muted",
        )}
      >
        <Place city={c.from.city} code={travelCode(c.from.icao)} tone={tone} muted={cancelled} />
        <ArrowRight className="text-muted size-5 shrink-0 sm:size-6" aria-label="→" />
        <Place city={c.to.city} code={travelCode(c.to.icao)} tone={tone} muted={cancelled} />
      </p>
      <p className="text-muted tabular mt-2 text-[15px] first-letter:uppercase sm:text-base">{when}</p>
    </header>
  );
}

function Place({ city, code, tone, muted }: { city: string; code: string; tone: FlapTone; muted: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap sm:gap-2.5">
      {city}
      <span className="sr-only">{code}</span>
      {/* Smaller tiles on a phone, so both cities fit on one line. */}
      <span aria-hidden className="sm:hidden">
        <FlapCode code={code} tone={tone} muted={muted} size="sm" />
      </span>
      <span aria-hidden className="hidden sm:inline">
        <FlapCode code={code} tone={tone} muted={muted} />
      </span>
    </span>
  );
}
