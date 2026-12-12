/**
 * The role switcher: one person (the product's owner) signs in once and moves
 * between the demo accounts — an owner, their assistant, a pilot, finance… — to
 * see the portal exactly as each of them does. Every switch is a real session
 * for that account, so every screen and permission is the real one.
 *
 * Only emails in ROLE_SWITCHER_EMAILS (plus the demo account outside production)
 * may switch, and only into the demo personas below, which exist only in a
 * seeded database. Who is really switching rides in a signed, httpOnly cookie
 * bound to that person and expiring after 8 hours.
 */
import "server-only";
import type { BetterAuthPlugin, GenericEndpointContext } from "better-auth";
import { APIError, createAuthEndpoint, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { env, isLiveProduction } from "@/lib/env";
import {
  canSwitch as canSwitchWith,
  decodeOrigin,
  encodeOrigin,
  SWITCHER_COOKIE,
  SWITCHER_TTL_SECONDS,
} from "./switcher-origin";
import { recordAudit } from "@/lib/services/audit";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/schema";

/** The roles one can switch into, in menu order, grouped by side. */
export const PERSONAS = [
  { key: "owner", email: "owner@jet.test", group: "owners", landing: "/" },
  { key: "assistant", email: "assistant@jet.test", group: "owners", landing: "/" },
  { key: "newcomer", email: "nouveau@jet.test", group: "owners", landing: "/" },
  { key: "manager", email: "gestion@jet.test", group: "owners", landing: "/billing" },
  { key: "admin", email: "admin@jet.test", group: "team", landing: "/admin" },
  { key: "dispatch", email: "dispatch@jet.test", group: "team", landing: "/admin" },
  { key: "finance", email: "finance@jet.test", group: "team", landing: "/admin" },
  { key: "pilot", email: "pilote@jet.test", group: "team", landing: "/pilot" },
] as const;

export type PersonaKey = (typeof PERSONAS)[number]["key"];
const PERSONA_KEYS = PERSONAS.map((p) => p.key) as [PersonaKey, ...PersonaKey[]];

/** Who may switch. */
export const canSwitch = (email: string) => canSwitchWith(email, env.ROLE_SWITCHER_EMAILS, isLiveProduction);

type Ctx = GenericEndpointContext;

const cookieOptions = (ctx: Ctx, maxAge: number) => ({
  ...ctx.context.authCookies.sessionToken.attributes,
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge,
});

/** The signed-in person, and who is really behind the switch (them, or the person in the cookie). */
async function currentAndOrigin(ctx: Ctx) {
  const current = await getSessionFromCtx(ctx);
  if (!current) throw new APIError("UNAUTHORIZED");
  if (canSwitch(current.user.email)) return { current, origin: current.user };
  const originId = decodeOrigin(env.BETTER_AUTH_SECRET, ctx.getCookie(SWITCHER_COOKIE) ?? undefined);
  const origin = originId ? await ctx.context.internalAdapter.findUserById(originId) : null;
  if (!origin || !canSwitch(origin.email)) throw new APIError("FORBIDDEN");
  return { current, origin };
}

/** Ends the session being left and opens one for `userId`. */
async function moveSession(ctx: Ctx, currentToken: string, userId: string) {
  const user = await ctx.context.internalAdapter.findUserById(userId);
  if (!user) throw new APIError("NOT_FOUND");
  const session = await ctx.context.internalAdapter.createSession(user.id);
  if (!session) throw new APIError("INTERNAL_SERVER_ERROR");
  await ctx.context.internalAdapter.deleteSession(currentToken);
  await setSessionCookie(ctx, { session, user });
  return user;
}

export const roleSwitcher = () =>
  ({
    id: "role-switcher",
    endpoints: {
      assumeRole: createAuthEndpoint(
        "/switcher/assume",
        { method: "POST", body: z.object({ persona: z.enum(PERSONA_KEYS) }) },
        async (ctx) => {
          const { current, origin } = await currentAndOrigin(ctx);
          const persona = PERSONAS.find((p) => p.key === ctx.body.persona)!;
          const found = await ctx.context.internalAdapter.findUserByEmail(persona.email);
          if (!found) throw new APIError("NOT_FOUND", { message: "This demo account isn't in the database." });
          const user = await moveSession(ctx, current.session.token, found.user.id);
          ctx.setCookie(
            SWITCHER_COOKIE,
            encodeOrigin(env.BETTER_AUTH_SECRET, origin.id),
            cookieOptions(ctx, SWITCHER_TTL_SECONDS),
          );
          await recordAudit(db, {
            actorUserId: origin.id,
            action: "auth.switch_role",
            entityType: "user",
            entityId: user.id,
            after: { persona: persona.key },
          });
          return ctx.json({ redirect: persona.landing });
        },
      ),
      returnToSelf: createAuthEndpoint("/switcher/return", { method: "POST" }, async (ctx) => {
        const { current, origin } = await currentAndOrigin(ctx);
        if (current.user.id !== origin.id) await moveSession(ctx, current.session.token, origin.id);
        ctx.setCookie(SWITCHER_COOKIE, "", cookieOptions(ctx, 0));
        return ctx.json({ redirect: (origin as { staffRole?: string | null }).staffRole ? "/admin" : "/" });
      }),
    },
  }) satisfies BetterAuthPlugin;

/**
 * What the switcher shows for the person on screen: null for everyone else.
 * `current` is the persona being viewed, or null when on one's own account.
 */
export async function getSwitcherState(viewer: { id: string; name: string; email: string }) {
  let originName = viewer.name;
  if (!canSwitch(viewer.email)) {
    const originId = decodeOrigin(env.BETTER_AUTH_SECRET, (await cookies()).get(SWITCHER_COOKIE)?.value);
    if (!originId) return null;
    const [origin] = await db
      .select({ name: userTable.name, email: userTable.email })
      .from(userTable)
      .where(eq(userTable.id, originId));
    if (!origin || !canSwitch(origin.email)) return null;
    originName = origin.name;
  }
  const current = PERSONAS.find((p) => p.email === viewer.email.toLowerCase())?.key ?? null;
  return { originName, current, viewerName: viewer.name };
}
