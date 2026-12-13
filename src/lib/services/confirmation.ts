/**
 * A flight's confirmation: the page an owner keeps and sends to the people flying with them.
 * The owner opens theirs from the portal (their hours too); anyone with the signed link sees
 * the same page without the owner's hours, costs or company details.
 */
import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { aircraft, files } from "@/lib/db/schema";
import type { Actor } from "@/lib/auth/policy";
import { airport, airportTimeZone } from "@/lib/airports";
import { LINK_GRACE_MS, confirmationCode, readConfirmationToken, signConfirmationToken } from "@/lib/confirmation-link";
import { env } from "@/lib/env";
import { storage } from "@/lib/storage";
import { getOwnerHome } from "./dashboard";
import { NotFoundError } from "./errors";
import { getOwnerFlightDetail } from "./flight-detail";
import { getFlightUnchecked } from "./flights";
import type { AircraftLive } from "./tracking";

type Place = { icao: string; name: string; city: string };
const place = (code: string): Place => {
  const a = airport(code);
  return { icao: code, name: a?.name ?? code, city: a?.city ?? code };
};

export type ConfirmationState = "confirmed" | "in_air" | "flown" | "cancelled";

export type ConfirmationDoc = {
  id: string;
  code: string;
  state: ConfirmationState;
  from: Place;
  to: Place;
  fromTimeZone: string;
  toTimeZone: string;
  departsAt: Date;
  arrivesAt: Date | null;
  minutes: number | null;
  registration: string;
  model: string;
  photoUrl: string | null;
  pilotName: string | null;
  pilotImage: string | null;
  passengers: number | null;
  fboName: string | null;
  fboAddress: string | null;
  cancelReason: string | null;
  ownerName: string | null;
  /** Leaves or lands outside Canada: passports and customs. */
  international: boolean;
  route: AircraftLive | null;
};

type FlightRow = Awaited<ReturnType<typeof getFlightUnchecked>>;

const minutesOf = (f: FlightRow, reported: number | null = null) =>
  reported ??
  f.flightMinutes ??
  (f.arrivesAt ? Math.round((f.arrivesAt.getTime() - f.departsAt.getTime()) / 60_000) : null);

function stateOf(f: FlightRow, inAir: boolean, now: Date): ConfirmationState {
  if (f.status === "cancelled") return "cancelled";
  if (f.status === "completed") return "flown";
  if (inAir) return "in_air";
  const lands = f.arrivesAt ?? new Date(f.departsAt.getTime() + (f.flightMinutes ?? 120) * 60_000);
  if (f.departsAt <= now && lands > now) return "in_air";
  return lands <= now ? "flown" : "confirmed";
}

/** The two airports on the map, without the live position (the shared link has no session to ask for it). */
function staticRoute(f: FlightRow, model: string, photoUrl: string | null, now: Date): AircraftLive | null {
  const from = airport(f.fromAirport);
  const to = airport(f.toAirport);
  if (!from || !to) return null;
  return {
    aircraftId: f.aircraftId,
    registration: f.registration,
    model,
    photoUrl,
    state: "on_ground",
    position: null,
    stale: false,
    place: f.status === "completed" ? to : from,
    flightOf: null,
    coOwnerName: null,
    leg: {
      from,
      to,
      departsAt: f.departsAt.toISOString(),
      eta: f.arrivesAt?.toISOString() ?? null,
      progress: f.status === "completed" ? 1 : 0,
    },
    nextFlight: null,
    source: null,
    generatedAt: now.toISOString(),
  };
}

function doc(
  f: FlightRow,
  extra: Pick<ConfirmationDoc, "model" | "photoUrl" | "route" | "pilotName" | "pilotImage" | "minutes"> & {
    inAir: boolean;
  },
  now: Date,
): ConfirmationDoc {
  return {
    id: f.id,
    code: confirmationCode(f.id),
    state: stateOf(f, extra.inAir, now),
    from: place(f.fromAirport),
    to: place(f.toAirport),
    fromTimeZone: airportTimeZone(f.fromAirport),
    toTimeZone: airportTimeZone(f.toAirport),
    departsAt: f.departsAt,
    arrivesAt: f.arrivesAt,
    minutes: extra.minutes,
    registration: f.registration,
    model: extra.model,
    photoUrl: extra.photoUrl,
    pilotName: extra.pilotName,
    pilotImage: extra.pilotImage,
    passengers: f.passengers,
    fboName: f.fboName,
    fboAddress: f.fboAddress,
    cancelReason: f.cancelReason,
    ownerName: f.ownerName,
    international: !f.fromAirport.startsWith("C") || !f.toAirport.startsWith("C"),
    route: extra.route,
  };
}

/** When a shared link stops working: 30 days after the flight lands. */
const linkExpiry = (f: { departsAt: Date; arrivesAt: Date | null }) =>
  new Date((f.arrivesAt ?? f.departsAt).getTime() + LINK_GRACE_MS);

/**
 * The owner's confirmation of one of their own flights, with what only they see: the hours it
 * uses and what's left after it, and the link to send to their passengers.
 */
export async function getOwnerConfirmation(db: Db, actor: Actor, id: string, now = new Date()) {
  // getOwnerFlightDetail checks the flight is on one of the actor's own shares (authorize inside).
  const detail = await getOwnerFlightDetail(db, actor, id, now);
  const f = detail.flight;
  const minutes = minutesOf(f, detail.reportedMinutes);
  const confirmation = doc(
    f,
    {
      model: f.model,
      photoUrl: detail.photoUrl,
      route: detail.route,
      pilotName: detail.pilotName,
      pilotImage: detail.pilotImage,
      minutes,
      inAir: detail.inAir,
    },
    now,
  );

  const summary = (await getOwnerHome(db, actor)).find((s) => s.shareId === f.shareId);
  // The ledger counts a flight once it is flown; until then, what's left after this one is an estimate.
  const counted = confirmation.state === "flown";
  const hours =
    summary && minutes !== null && confirmation.state !== "cancelled"
      ? {
          trip: minutes,
          remainingAfter: counted ? summary.minutesRemaining : summary.minutesRemaining - minutes,
          annual: summary.annualMinutes,
          estimated: !counted,
        }
      : null;

  return {
    confirmation,
    hours,
    shareUrl: `${env.BETTER_AUTH_URL}/c/${signConfirmationToken(f.id, linkExpiry(f))}`,
  };
}

/**
 * The same confirmation, opened from a shared link: no session, so the signed token is the
 * only key. Nothing about the owner's hours, money or company beyond the name on the booking.
 */
export async function getSharedConfirmation(db: Db, token: string, now = new Date()) {
  const id = readConfirmationToken(token, now);
  if (!id) throw new NotFoundError("flight");
  const f = await getFlightUnchecked(db, id);
  const [plane] = await db
    .select({ model: aircraft.model, photoFileId: aircraft.photoFileId })
    .from(aircraft)
    .where(eq(aircraft.id, f.aircraftId));
  // The portal's photo route needs a session; the link serves the photo itself, by the same token.
  const photoUrl = plane?.photoFileId ? `/c/${token}/photo?v=${plane.photoFileId}` : null;
  const model = plane?.model ?? "";
  return doc(
    f,
    {
      model,
      photoUrl,
      route: staticRoute(f, model, photoUrl, now),
      pilotName: f.pilotName,
      pilotImage: f.pilotImage,
      minutes: minutesOf(f),
      inAir: false,
    },
    now,
  );
}

/** The aircraft's own photo for a shared link: a short-lived signed download, like the portal's. */
export async function sharedAircraftPhoto(db: Db, token: string, now = new Date()) {
  const id = readConfirmationToken(token, now);
  if (!id) throw new NotFoundError("flight");
  const f = await getFlightUnchecked(db, id);
  const [row] = await db
    .select({ key: files.storageKey, contentType: files.contentType })
    .from(aircraft)
    .innerJoin(files, eq(files.id, aircraft.photoFileId))
    .where(eq(aircraft.id, f.aircraftId));
  if (!row) throw new NotFoundError("photo");
  return storage().presignDownload(row.key, { filename: "photo", contentType: row.contentType, inline: true });
}
