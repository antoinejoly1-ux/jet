import { z } from "zod";

/**
 * Server environment, validated once at startup so a missing variable fails
 * loudly instead of surfacing as a confusing runtime error.
 */
const schema = z.object({
  DATABASE_URL: z.string().url(),
  /** Connections per server instance. Keep it small on serverless hosts behind a pooler. */
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url(),
  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
  /** Microsoft accounts (Outlook, Hotmail, Microsoft 365), from an Entra app registration. */
  MICROSOFT_CLIENT_ID: z.string().optional().default(""),
  MICROSOFT_CLIENT_SECRET: z.string().optional().default(""),
  /**
   * Sign in with Apple: the Services ID, and the client secret, a JWT signed with the
   * team's .p8 key. Apple caps that JWT at six months, so it is renewed twice a year.
   */
  APPLE_CLIENT_ID: z.string().optional().default(""),
  APPLE_CLIENT_SECRET: z.string().optional().default(""),
  /** Comma-separated emails allowed to switch between the demo roles from inside the portal. */
  ROLE_SWITCHER_EMAILS: z.string().optional().default(""),
  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z.string().default("Univair Management <noreply@example.com>"),
  /**
   * "s3" in production (private bucket in ca-central-1); "local" for development and tests;
   * "database" for staging deployments without a bucket (files kept in Postgres).
   */
  STORAGE_DRIVER: z.enum(["local", "s3", "database"]).default("local"),
  S3_BUCKET: z.string().optional().default(""),
  S3_REGION: z.string().default("ca-central-1"),
  LOCAL_STORAGE_DIR: z.string().default("tmp/storage"),
  /** "off" only for end-to-end test runs, which sign in many times a minute. */
  AUTH_RATE_LIMIT: z.enum(["on", "off"]).default("on"),
  /** 32 random bytes, base64: encrypts webhook secrets and integration credentials. Derived from BETTER_AUTH_SECRET if unset. */
  ENCRYPTION_KEY: z.string().optional().default(""),
  /** Shared secret scheduled jobs send to /api/cron/*. Jobs refuse to run without it. */
  CRON_SECRET: z
    .string()
    .min(16)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  /** Law 25: the person in charge of protecting personal information, published on /privacy. */
  PRIVACY_OFFICER_NAME: z.string().optional().default(""),
  PRIVACY_OFFICER_EMAIL: z.string().optional().default(""),
  /** The operator's legal name, as it should appear in the privacy policy. */
  OPERATOR_LEGAL_NAME: z.string().optional().default(""),
  /** Shown to owners as a "call to book" button. Optional until the operator's number is settled. */
  OPERATOR_PHONE: z.string().optional().default(""),
  /**
   * Where live positions come from: `demo` simulates scheduled flights (development, demos),
   * `opensky` is free live ADS-B, `flightaware` needs FLIGHTAWARE_API_KEY.
   */
  TRACKING_PROVIDER: z.enum(["demo", "opensky", "flightaware"]).default("demo"),
  FLIGHTAWARE_API_KEY: z.string().optional().default(""),
  OPENSKY_CLIENT_ID: z.string().optional().default(""),
  OPENSKY_CLIENT_SECRET: z.string().optional().default(""),
  /**
   * Staff two-step verification is offered and recommended (Account → Security), not forced:
   * the client chose Google, Outlook and Apple as the main way in. "true" makes every staff
   * member set it up before reaching Admin or the pilot pages.
   */
  REQUIRE_STAFF_2FA: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export const env = schema.parse(process.env);

export const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/** The sign-in providers offered next to email, and whether each has its keys. */
export const SOCIAL_PROVIDERS = ["google", "microsoft", "apple"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];
export const socialConfigured: Record<SocialProvider, boolean> = {
  google: googleEnabled,
  microsoft: Boolean(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET),
  apple: Boolean(env.APPLE_CLIENT_ID && env.APPLE_CLIENT_SECRET),
};

/** Production on Vercel. Previews, local work and tests are not. */
export const isLiveProduction = process.env.VERCEL_ENV === "production";

/**
 * The buttons sign-in and sign-up show: Google, Outlook and Apple, always. A provider without its
 * keys yet is shown all the same (`ready: false`): pressing it says to use email for now.
 */
export const socialButtons = SOCIAL_PROVIDERS.map((provider) => ({ provider, ready: socialConfigured[provider] }));
