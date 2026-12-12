"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { flash } from "@/lib/flash";
import { formError, formValues, type FormState } from "@/lib/forms";
import {
  deleteMaintenance,
  planMaintenance,
  setMaintenanceStatus,
  updateMaintenance,
  type MaintenanceStatus,
} from "@/lib/services/maintenance";
import type { MaintenanceInput } from "@/lib/validation/operations";

function refresh() {
  revalidatePath("/admin/maintenance");
  revalidatePath("/admin/aircraft", "layout");
}

export async function planMaintenanceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const state = await planMaintenanceInPlaceAction(_prev, formData);
  if (state.status !== "success") return state;
  redirect("/admin/maintenance");
}

/** Plans from the board's sheet: the board refreshes behind it, and the sheet closes on success. */
export async function planMaintenanceInPlaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await planMaintenance(db, viewer, formValues(formData) as unknown as MaintenanceInput);
  } catch (err) {
    return formError(err, formValues(formData));
  }
  await flash("maintenanceSaved");
  refresh();
  return { status: "success" };
}

export async function updateMaintenanceAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await updateMaintenance(db, viewer, id, formValues(formData) as unknown as MaintenanceInput);
  } catch (err) {
    return formError(err, formValues(formData));
  }
  await flash("maintenanceSaved");
  refresh();
  redirect("/admin/maintenance");
}

export async function setMaintenanceStatusAction(
  id: string,
  status: MaintenanceStatus,
  _prev: FormState,
): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await setMaintenanceStatus(db, viewer, id, status);
  } catch (err) {
    return formError(err);
  }
  await flash("maintenanceStatus");
  refresh();
  return { status: "success" };
}

export async function deleteMaintenanceAction(id: string, _prev: FormState): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await deleteMaintenance(db, viewer, id);
  } catch (err) {
    return formError(err);
  }
  await flash("maintenanceDeleted");
  refresh();
  return { status: "success" };
}
