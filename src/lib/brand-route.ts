import { NextResponse } from "next/server";
import { BRAND_COOKIE, type Brand } from "@/lib/brand";

/**
 * /univair opens Univair's own version in this browser, /hexstone goes back to Hexstone's. Only a
 * display preference, so it needs no account and changes nothing for anyone else.
 */
export function switchBrand(request: Request, brand: Brand) {
  const response = NextResponse.redirect(new URL("/", request.url));
  if (brand === "hexstone") response.cookies.delete(BRAND_COOKIE);
  else response.cookies.set(BRAND_COOKIE, brand, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return response;
}
