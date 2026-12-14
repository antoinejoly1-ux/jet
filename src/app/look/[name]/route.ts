import { NextResponse } from "next/server";
import { LOOK_COOKIE, parseLook } from "@/lib/theme";

/**
 * The staging link for a look: /look/navy turns it on for this browser, /look/standard turns it
 * off. Only a display preference, so it needs no account and changes nothing for anyone else.
 */
export async function GET(request: Request, { params }: RouteContext<"/look/[name]">) {
  const look = parseLook((await params).name);
  const response = NextResponse.redirect(new URL("/", request.url));
  // "standard" is stored too, not cleared: Univair's version would otherwise fall back to navy.
  response.cookies.set(LOOK_COOKIE, look, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return response;
}
