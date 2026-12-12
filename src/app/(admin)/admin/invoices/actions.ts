"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formError, formValues, type FormState } from "@/lib/forms";
import { createInvoice, recordPayment, reversePayment, voidInvoice, type PaymentInput } from "@/lib/services/invoices";
import type { InvoiceInput } from "@/lib/validation/finance";

export async function createInvoiceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await createInvoice(db, viewer, formValues(formData) as unknown as InvoiceInput);
  } catch (err) {
    return formError(err, formValues(formData));
  }
  revalidatePath("/admin/invoices");
  redirect("/admin/invoices?created=1");
}

/** Money received on an invoice: all of the balance or part of it. */
export async function recordPaymentAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  const values = formValues(formData);
  try {
    await recordPayment(db, viewer, id, {
      amount: values.amount ?? "",
      paidOn: values.paidOn || undefined,
      method: (values.method || "transfer") as PaymentInput["method"],
      reference: values.reference,
    });
  } catch (err) {
    return formError(err, values);
  }
  revalidatePath("/admin", "layout");
  return { status: "success" };
}

/** A payment recorded by mistake: a reversing entry cancels it. */
export async function reversePaymentAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await reversePayment(db, viewer, id, String(formData.get("paymentId") ?? ""));
  } catch (err) {
    return formError(err);
  }
  revalidatePath("/admin", "layout");
  return { status: "success" };
}

export async function voidInvoiceAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  try {
    await voidInvoice(db, viewer, id, String(formData.get("reason") ?? ""));
  } catch (err) {
    return formError(err, formValues(formData));
  }
  revalidatePath("/admin", "layout");
  return { status: "success" };
}
