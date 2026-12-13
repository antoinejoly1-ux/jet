import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { flightIcs } from "@/lib/ics";
import { orNotFound } from "@/lib/route-errors";
import { getSharedConfirmation } from "@/lib/services/confirmation";

/** « Add to calendar » for whoever got the link: the same event as the owner's, pointing back to the link. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return orNotFound(async () => {
    const c = await getSharedConfirmation(db, token);
    const t = await getTranslations("ownerFlightDetail");
    const route = `${c.from.icao} → ${c.to.icao}`;
    const place = [c.fboName, c.fboAddress].filter(Boolean).join(", ") || c.from.name;
    const ics = flightIcs({
      uid: `${c.id}@univair`,
      start: c.departsAt,
      end: c.arrivesAt ?? new Date(c.departsAt.getTime() + (c.minutes ?? 120) * 60_000),
      title: t("calendarTitle", { route, registration: c.registration }),
      location: place,
      description: [c.pilotName ? t("calendarPilot", { name: c.pilotName }) : null, t("calendarFbo", { place })]
        .filter(Boolean)
        .join("\n"),
      url: `${env.BETTER_AUTH_URL}/c/${token}`,
      cancelled: c.state === "cancelled",
    });
    return new Response(ics, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${c.from.icao}-${c.to.icao}.ics"`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
