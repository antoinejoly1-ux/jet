"use server";

import { revalidatePath } from "next/cache";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dayStart } from "@/lib/availability-days";
import { assertNotViewingAs, requireViewer } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { flash } from "@/lib/flash";
import { formError, formValues, type FormState } from "@/lib/forms";
import { lang } from "@/lib/locale";
import {
  checkRequestDates,
  requestFlight,
  updateFlightRequest,
  withdrawFlightRequest,
  type DayCheck,
  type FlightRequestInput,
} from "@/lib/services/flight-requests";

/** The owner's "Request a flight" sheet: a new request, or changes to one still waiting. */
export async function requestFlightAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  const values = formValues(formData);
  const { requestId, ...input } = values;
  // An unticked round trip sends no return, even if one was typed before unticking.
  if (!input.returnDate) delete input.returnTime;
  try {
    assertNotViewingAs(viewer);
    const locale = lang(await getLocale());
    if (requestId) await updateFlightRequest(db, viewer, requestId, input as unknown as FlightRequestInput, locale);
    else await requestFlight(db, viewer, input as unknown as FlightRequestInput, locale);
  } catch (err) {
    return formError(err, values);
  }
  await flash(requestId ? "requestUpdated" : "flightRequested");
  revalidatePath("/", "layout");
  return { status: "success" };
}

export async function withdrawFlightRequestAction(id: string, _prev: FormState): Promise<FormState> {
  const viewer = await requireViewer();
  try {
    assertNotViewingAs(viewer);
    await withdrawFlightRequest(db, viewer, id);
  } catch (err) {
    return formError(err);
  }
  await flash("requestWithdrawn");
  revalidatePath("/", "layout");
  return { status: "success" };
}

export type DateNote = { tone: "success" | "info" | "warning" | "danger"; text: string };

/**
 * What the aircraft's calendar says about the days in the sheet, in a
 * sentence: free, the owner's own flight, someone else's booking (a warning,
 * the team suggests alternatives), or maintenance (refused).
 */
export async function checkRequestDatesAction(q: {
  shareId: string;
  date: string;
  time?: string;
  returnDate?: string;
  returnTime?: string;
}): Promise<{ outbound: DateNote | null; return: DateNote | null }> {
  const viewer = await requireViewer();
  const valid = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!valid(q.date)) return { outbound: null, return: null };
  const t = await getTranslations("requestFlight.calendar");
  const format = await getFormatter();
  const clock = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit" });
  const span = (p: DayCheck["periods"][number], day: string) => {
    const startsBefore = p.startsAt < dayStart(day);
    const from = startsBefore ? null : clock(p.startsAt);
    const until = format.dateTime(p.endsAt, { day: "numeric", month: "short" });
    return from ? t("range", { from, to: clock(p.endsAt) }) : t("until", { date: until });
  };
  const note = (c: DayCheck, day: string): DateNote => {
    if (c.blocking) return { tone: "danger", text: t("maintenanceBlocking") };
    const maintenance = c.periods.find((p) => p.kind === "maintenance");
    if (maintenance) return { tone: "warning", text: t("maintenance", { range: span(maintenance, day) }) };
    const other = c.periods.find((p) => !p.mine);
    if (other)
      return {
        tone: "warning",
        text: other.ownerName?.trim()
          ? t("bookedBy", { range: span(other, day), name: other.ownerName.trim() })
          : t("booked", { range: span(other, day) }),
      };
    const mine = c.periods.find((p) => p.mine);
    if (mine) return { tone: "info", text: t("mine", { route: mine.label ?? "", time: clock(mine.startsAt) }) };
    return { tone: "success", text: t("free") };
  };
  try {
    const result = await checkRequestDates(db, viewer, {
      shareId: q.shareId,
      date: q.date,
      time: q.time || null,
      returnDate: valid(q.returnDate) && q.returnDate! >= q.date ? q.returnDate : null,
      returnTime: q.returnTime || null,
    });
    return {
      outbound: note(result.outbound, q.date),
      return: result.return && q.returnDate ? note(result.return, q.returnDate) : null,
    };
  } catch {
    // The calendar is a hint: when it can't be read, the request still goes through and dispatch checks.
    return { outbound: null, return: null };
  }
}
