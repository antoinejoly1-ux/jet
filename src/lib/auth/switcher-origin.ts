/**
 * Who is really behind a role switch, in a signed cookie bound to that person
 * and expiring after 8 hours; and who may switch at all. Pure functions, so
 * they're tested without a server.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SWITCHER_COOKIE = "role_switcher";
export const SWITCHER_TTL_SECONDS = 8 * 60 * 60;

/** The demo account that holds the switcher on previews and in local work. */
export const DEMO_SWITCHER_EMAIL = "demo@jet.test";

const sign = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function encodeOrigin(secret: string, userId: string, now = Date.now()): string {
  const payload = `${userId}.${now + SWITCHER_TTL_SECONDS * 1000}`;
  return `${payload}.${sign(secret, payload)}`;
}

/** The id of the person really switching, when the cookie is genuine and fresh. */
export function decodeOrigin(secret: string, value: string | undefined, now = Date.now()): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [userId, expires, signature] = parts as [string, string, string];
  const expected = Buffer.from(sign(secret, `${userId}.${expires}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Number(expires) < now) return null;
  return userId;
}

/** The emails in ROLE_SWITCHER_EMAILS, plus the demo account anywhere but live production. */
export function canSwitch(email: string, configured: string, liveProduction: boolean): boolean {
  const allowed = configured
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!liveProduction) allowed.push(DEMO_SWITCHER_EMAIL);
  return allowed.includes(email.trim().toLowerCase());
}
