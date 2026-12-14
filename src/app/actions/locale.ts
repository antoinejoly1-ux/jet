"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { LOCALE_COOKIE } from "@/i18n/request";
import { getViewer } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { setLocale } from "@/lib/services/account";

/** The EN / FR switch in the top bar: anyone can flip it; a signed-in person keeps it on their profile too. */
export async function switchLocaleAction(formData: FormData) {
  const locale = z.enum(["en", "fr"]).parse(formData.get("locale"));
  const viewer = await getViewer();
  if (viewer && !viewer.viewingAs) await setLocale(db, viewer.id, locale);
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
