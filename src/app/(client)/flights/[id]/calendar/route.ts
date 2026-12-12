import { getTranslations } from "next-intl/server";
import { airport } from "@/lib/airports";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { flightIcs } from "@/lib/ics";
import { orNotFound } from "@/lib/route-errors";
import { getOwnerFlightDetail } from "@/lib/services/flight-detail";

/** « Add to calendar »: one of the owner's flights as an .ics event their calendar app opens. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAccess();
  const { id } = await params;
  return orNotFound(async () => {
    const { flight, pilotName } = await getOwnerFlightDetail(db, viewer, id);
    const t = await getTranslations("ownerFlightDetail");
    const route = `${flight.fromAirport} → ${flight.toAirport}`;
    const place = [flight.fboName, flight.fboAddress].filter(Boolean).join(", ") || airport(flight.fromAirport)?.name;
    const ics = flightIcs({
      uid: `${flight.id}@univair`,
      start: flight.departsAt,
      end: flight.arrivesAt ?? new Date(flight.departsAt.getTime() + (flight.flightMinutes ?? 120) * 60_000),
      title: t("calendarTitle", { route, registration: flight.registration }),
      location: place ?? flight.fromAirport,
      description: [
        pilotName ? t("calendarPilot", { name: pilotName }) : null,
        place ? t("calendarFbo", { place }) : null,
      ]
        .filter(Boolean)
        .join("\n"),
      url: `${env.BETTER_AUTH_URL}/flights/${flight.id}`,
      cancelled: flight.status === "cancelled",
    });
    return new Response(ics, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${flight.fromAirport}-${flight.toAirport}.ics"`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
