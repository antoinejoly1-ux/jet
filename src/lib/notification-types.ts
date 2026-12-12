import { formatMoney } from "./format";
import { localeTag } from "./locale";
import { OPERATOR_TIME_ZONE } from "./time";

/** A flight's notification opens that flight; older ones, stored without its id, the list. */
function flightHref(d: Record<string, string>) {
  return d.flightId ? `/flights/${d.flightId}` : "/flights";
}

/**
 * Every kind of notification the portal sends, in one place: who it's for,
 * where it links, whether its email can be turned off, and whether it is about
 * money (then only members who see finances get it). Security emails
 * (sign-in links, password resets) aren't notifications and can't be.
 */
export const NOTIFICATION_TYPES = {
  "invoice.issued": { audience: "owner", optionalEmail: true, finance: true, href: () => "/invoices" },
  "invoice.payment_received": {
    audience: "owner",
    optionalEmail: true,
    finance: true,
    href: (d: Record<string, string>) => (d.invoiceId ? `/invoices/${d.invoiceId}` : "/invoices"),
  },
  "budget.published": { audience: "owner", optionalEmail: true, finance: true, href: () => "/finances" },
  "hours.low": { audience: "owner", optionalEmail: true, href: () => "/" },
  "maintenance.planned": { audience: "owner", optionalEmail: true, href: () => "/aircraft" },
  "message.from_dispatch": { audience: "owner", optionalEmail: true, href: () => "/messages" },
  "flight.confirmed": { audience: "owner", optionalEmail: true, href: flightHref },
  "flight.declined": { audience: "owner", optionalEmail: true, href: () => "/flights" },
  "flight.scheduled": { audience: "owner", optionalEmail: true, href: flightHref },
  "flight.changed": { audience: "owner", optionalEmail: true, href: flightHref },
  // Nobody should learn at the FBO that their flight is off: this email can't be turned off.
  "flight.cancelled": { audience: "owner", optionalEmail: false, href: flightHref },
  "message.from_owner": {
    audience: "staff",
    optionalEmail: false,
    href: (d: Record<string, string>) => `/admin/messages/${d.conversationId}`,
  },
  "hours.low_staff": { audience: "staff", optionalEmail: false, href: () => "/admin/budgets" },
  "access.uninvited_sign_up": { audience: "staff", optionalEmail: false, href: () => "/admin/invitations" },
  "sync.failed": { audience: "staff", optionalEmail: false, href: () => "/admin/settings" },
  "report.submitted": {
    audience: "staff",
    optionalEmail: false,
    href: (d: Record<string, string>) => `/admin/flight-reports/${d.reportId}`,
  },
  // For the pilot: the flight to fix, on their own side.
  "report.returned": {
    audience: "staff",
    optionalEmail: false,
    href: (d: Record<string, string>) => `/pilot/flights/${d.flightId}`,
  },
  "privacy.request": { audience: "staff", optionalEmail: false, href: () => "/admin/settings/privacy" },
} as const satisfies Record<
  string,
  {
    audience: "owner" | "staff";
    optionalEmail: boolean;
    finance?: boolean;
    href: (d: Record<string, string>) => string;
  }
>;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

export const OPTIONAL_EMAIL_TYPES = (Object.keys(NOTIFICATION_TYPES) as NotificationType[]).filter(
  (k) => NOTIFICATION_TYPES[k].optionalEmail,
);

export const isNotificationType = (t: string): t is NotificationType => t in NOTIFICATION_TYPES;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;

/**
 * A moment as notifications say it, in the reader's language: « Wed, Dec 16, 7:45 a.m. » or
 * « mer. 16 déc., 7 h 45 », in the given zone (an airport's), named when it isn't Montréal's.
 */
export function formatNotificationTime(at: Date, locale: string, zone: string = OPERATOR_TIME_ZONE) {
  return new Intl.DateTimeFormat(localeTag(locale), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
    ...(zone === OPERATOR_TIME_ZONE ? {} : { timeZoneName: "short" }),
  }).format(at);
}

/**
 * Stored values are raw: whole numbers go back to numbers so messages can pluralize on them, and
 * instants (ISO, UTC) are written out in the reader's language at render time, in the zone stored
 * beside them (`whenTz` for `when`). A calendar day ("2026-12-25") is written out as a long date,
 * and an amount in cents with its currency beside it (`amountCurrency` for `amount`) as money.
 * Text stored already formatted by older versions shows as is.
 */
export const notificationValues = (data: Record<string, string>, locale = "en") =>
  Object.fromEntries(
    Object.entries(data).map(([k, v]) => {
      const currency = data[`${k}Currency`];
      if ((currency === "CAD" || currency === "USD") && /^-?\d+$/.test(v))
        return [k, formatMoney(Number(v), currency, locale)];
      if (/^\d+$/.test(v)) return [k, Number(v)];
      if (ISO_DAY.test(v))
        return [
          k,
          new Intl.DateTimeFormat(localeTag(locale), { dateStyle: "long", timeZone: "UTC" }).format(
            new Date(`${v}T12:00:00Z`),
          ),
        ];
      if (ISO_INSTANT.test(v))
        return [k, formatNotificationTime(new Date(v), locale, data[`${k}Tz`] || OPERATOR_TIME_ZONE)];
      return [k, v];
    }),
  );
