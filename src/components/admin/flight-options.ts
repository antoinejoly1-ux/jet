import "server-only";
import { getFormatter } from "next-intl/server";
import type { Actor } from "@/lib/auth/policy";
import { db } from "@/lib/db";
import { listAircraft } from "@/lib/services/aircraft";
import { listFlightShareOptions, listPilotOptions } from "@/lib/services/flights";

/** Aircraft and their active shares, and the team's pilots, for the flight form. */
export async function flightFormOptions(viewer: Actor) {
  const format = await getFormatter();
  const [fleet, shares, pilots] = await Promise.all([
    listAircraft(db, viewer),
    listFlightShareOptions(db, viewer),
    listPilotOptions(db, viewer),
  ]);
  return {
    pilots: pilots.map((p) => ({ id: p.id, label: p.name })),
    aircraft: fleet
      .filter((a) => a.status !== "inactive")
      .map((a) => ({ id: a.id, label: `${a.registration} · ${a.model}` })),
    shares: shares.map((s) => ({
      id: s.id,
      aircraftId: s.aircraftId,
      label: `${s.ownerName} (${format.number(s.percentageBp / 10000, { style: "percent", maximumFractionDigits: 2 })})`,
    })),
  };
}
