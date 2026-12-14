"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { flash } from "@/lib/flash";
import { formError, formValues, type FormState } from "@/lib/forms";
import { declineFlightRequest } from "@/lib/services/flight-requests";
import {
  cancelFlight,
  completeFlight,
  findScheduleConflicts,
  scheduleFlight,
  updateFlight,
} from "@/lib/services/flights";
import type { Actor } from "@/lib/auth/policy";
import { zonedLocalToUtc } from "@/lib/time";
import type { CompleteFlightInput, FlightInput } from "@/lib/validation/operations";

/** A clash as the flight form shows it: plain values a client component can format. */
export type ConflictView = {
  kind: "flight" | "maintenance" | "block" | "pilot";
  id: string;
  startsAt: string;
  endsAt: string | null;
  label: string | null;
  registration: string | null;
  pilotName: string | null;
};

type ConflictQuery = {
  aircraftId: string;
  departsAt: string;
  arrivesAt?: string;
  pilotUserId?: string;
  excludeFlightId?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function conflictsFor(viewer: Actor, q: ConflictQuery): Promise<ConflictView[]> {
  const departsAt = zonedLocalToUtc(q.departsAt ?? "");
  if (!UUID.test(q.aircraftId ?? "") || !departsAt) return [];
  const rows = await findScheduleConflicts(db, viewer, {
    aircraftId: q.aircraftId,
    departsAt,
    arrivesAt: q.arrivesAt ? zonedLocalToUtc(q.arrivesAt) : null,
    pilotUserId: q.pilotUserId && UUID.test(q.pilotUserId) ? q.pilotUserId : null,
    excludeFlightId: q.excludeFlightId && UUID.test(q.excludeFlightId) ? q.excludeFlightId : null,
  });
  return rows.map((c) => ({ ...c, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt?.toISOString() ?? null }));
}

/** The flight form asks as the dispatcher types: what else holds this aircraft or pilot then. */
export async function checkFlightConflictsAction(q: ConflictQuery): Promise<ConflictView[]> {
  const viewer = await requireStaff();
  return conflictsFor(viewer, q);
}

/**
 * A clash the dispatcher hasn't seen yet stops the save once, with the clash shown under the
 * schedule; saving again (the form says it was seen) keeps the flight as planned.
 */
async function unseenConflict(viewer: Actor, formData: FormData, excludeFlightId?: string) {
  if (formData.get("conflictsSeen") === "1") return false;
  const v = formValues(formData);
  const found = await conflictsFor(viewer, {
    aircraftId: v.aircraftId ?? "",
    departsAt: v.departsAt ?? "",
    arrivesAt: v.arrivesAt,
    pilotUserId: v.pilotUserId,
    excludeFlightId,
  });
  return found.length > 0;
}

/**
 * "Facturé à" is required: a share, or « Aucun — convoyage » ("none") said
 * out loud, so a flight is never billed to nobody by default.
 */
function flightValues(formData: FormData): FlightInput | FormState {
  const values = formValues(formData);
  if (!values.shareId)
    return { status: "error", code: "invalid", fields: { shareId: "required" }, values } satisfies FormState;
  return { ...values, shareId: values.shareId === "none" ? "" : values.shareId } as unknown as FlightInput;
}
const isState = (v: FlightInput | FormState): v is FormState => "status" in v;

/** Back on the list, on the right tab, with the saved flight scrolled into view and highlighted. */
function landOn(flight: { id: string; departsAt: Date }) {
  const view = flight.departsAt < new Date() ? "past" : "upcoming";
  redirect(`/admin/flights?view=${view}&new=${flight.id}`);
}

export async function scheduleFlightAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  const input = flightValues(formData);
  if (isState(input)) return input;
  const requestId = String(formData.get("requestId") ?? "") || undefined;
  const leg = formData.get("leg") === "return" ? "return" : "outbound";
  if (await unseenConflict(viewer, formData))
    return { status: "error", code: "schedule_conflict", values: formValues(formData) };
  let flight: { id: string; departsAt: Date };
  try {
    flight = await scheduleFlight(db, viewer, input, { requestId, leg });
  } catch (err) {
    return formError(err, formValues(formData));
  }
  await flash("flightScheduled");
  revalidatePath("/admin", "layout");
  // "Enregistrer et planifier le retour": the same form, reversed. From a request, its return leg comes next.
  if (formData.get("then") === "return")
    redirect(
      requestId && leg === "outbound"
        ? `/admin/flights/new?request=${requestId}`
        : `/admin/flights/new?returnOf=${flight.id}`,
    );
  landOn(flight);
  return { status: "success" };
}

/** Dispatch can't do it: the owner reads why, in the app and by email. */
export async function declineFlightRequestAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await declineFlightRequest(db, viewer, id, { reason: String(formData.get("reason") ?? "") });
  } catch (err) {
    return formError(err, formValues(formData));
  }
  await flash("requestDeclined");
  revalidatePath("/admin", "layout");
  return { status: "success" };
}

export async function updateFlightAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  const input = flightValues(formData);
  if (isState(input)) return input;
  if (await unseenConflict(viewer, formData, id))
    return { status: "error", code: "schedule_conflict", values: formValues(formData) };
  let flight: { id: string; departsAt: Date };
  try {
    flight = await updateFlight(db, viewer, id, input);
  } catch (err) {
    return formError(err, formValues(formData));
  }
  await flash("flightUpdated");
  revalidatePath("/admin/flights");
  landOn(flight);
  return { status: "success" };
}

export async function completeFlightAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await completeFlight(db, viewer, id, formValues(formData) as unknown as CompleteFlightInput);
  } catch (err) {
    return formError(err, formValues(formData));
  }
  await flash("flightClosed");
  revalidatePath("/admin", "layout");
  return { status: "success" };
}

export async function cancelFlightAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await cancelFlight(db, viewer, id, String(formData.get("reason") ?? ""));
  } catch (err) {
    return formError(err, formValues(formData));
  }
  await flash("flightCancelled");
  revalidatePath("/admin", "layout");
  return { status: "success" };
}
