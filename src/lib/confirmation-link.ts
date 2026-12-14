/**
 * A flight's confirmation, outside the portal: a short code people can read over the phone,
 * and a signed link the owner sends to their passengers. The link carries the flight id and
 * an expiry, signed with a key derived from BETTER_AUTH_SECRET, so it needs no table and
 * can't be forged or stretched; it stops working 30 days after the flight.
 */
import "server-only";
import { createHash, createHmac, hkdfSync } from "node:crypto";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";

/** No 0/O, 1/I or similar look-alikes: it gets read aloud and typed. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** « UVR-7K3M2Q »: the same for a flight every time, different between flights. */
export function confirmationCode(flightId: string): string {
  const bytes = createHash("sha256").update(`confirmation:${flightId}`).digest();
  let code = "";
  for (let i = 0; i < 6; i++) code += ALPHABET[bytes[i]! % ALPHABET.length];
  return `UVR-${code}`;
}

/** How long a shared link keeps working once the flight is over. */
export const LINK_GRACE_MS = 30 * 86_400_000;

const key = () => Buffer.from(hkdfSync("sha256", env.BETTER_AUTH_SECRET, "jet", "confirmation-link", 32));

const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url").slice(0, 32);

/** The token in /c/<token>: the flight id, when the link expires, and a signature over both. */
export function signConfirmationToken(flightId: string, expiresAt: Date): string {
  const payload = `${flightId}.${Math.floor(expiresAt.getTime() / 1000).toString(36)}`;
  return `${Buffer.from(payload).toString("base64url")}.${sign(payload)}`;
}

/** The flight a token opens, or null when it is malformed, tampered with or expired. */
export function readConfirmationToken(token: string, now = new Date()): string | null {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const payload = Buffer.from(encoded, "base64url").toString("utf8");
  if (!safeEqual(sign(payload), signature)) return null;
  const [flightId, exp] = payload.split(".");
  if (!flightId || !exp) return null;
  const expiresAt = parseInt(exp, 36) * 1000;
  if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) return null;
  return flightId;
}
