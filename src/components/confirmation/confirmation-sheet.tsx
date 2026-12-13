import {
  Bell,
  Briefcase,
  CalendarPlus,
  IdCard,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Phone,
  Plane,
  RefreshCw,
  Users,
} from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Star } from "@/components/brand/logo";
import { ShareLinkButton } from "@/components/confirmation/share-card";
import { FlapCode } from "@/components/flights/route-codes";
import { RouteMap } from "@/components/tracking/route-map";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LiveDot } from "@/components/ui/live-dot";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { scenes, team, type Scene } from "@/lib/imagery";
import { formatHours } from "@/lib/format";
import { formatPhone, telHref } from "@/lib/phone";
import type { ConfirmationDoc, ConfirmationState } from "@/lib/services/confirmation";
import { cn } from "@/lib/utils";

/** Half an hour before wheels up: when passengers should be at the terminal. */
const EARLY_MS = 30 * 60_000;

const TONE: Record<ConfirmationState, "info" | "success" | "neutral"> = {
  confirmed: "info",
  in_air: "success",
  flown: "success",
  cancelled: "neutral",
};

/** The times and days a confirmation shows, each in its own airport's zone. */
async function clock() {
  const format = await getFormatter();
  const locale = await getLocale();
  return {
    locale,
    time: (d: Date, timeZone: string) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone }),
    zone: (d: Date, timeZone: string) =>
      format.dateTime(d, { timeZoneName: "short", timeZone }).split(" ").at(-1) ?? "",
    day: (d: Date, timeZone: string) =>
      format.dateTime(d, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone }),
    shortDay: (d: Date, timeZone: string) =>
      format.dateTime(d, { weekday: "short", day: "numeric", month: "short", timeZone }),
  };
}

const landsAt = (c: ConfirmationDoc) =>
  c.arrivesAt ?? (c.minutes ? new Date(c.departsAt.getTime() + c.minutes * 60_000) : null);

/** The confirmation's state, drawn like every other status in the portal. */
export async function ConfirmationBadge({ state }: { state: ConfirmationState }) {
  const t = await getTranslations("confirmation.state");
  return (
    <Badge tone={TONE[state]} className={cn(state === "in_air" && "gap-1.5")}>
      {state === "in_air" ? <LiveDot className="size-2" /> : null}
      {t(state)}
    </Badge>
  );
}

/** One photograph per moment: boarding before, the cabin in the air, a toast once landed. */
const HERO_SCENE: Record<ConfirmationState, Scene> = {
  confirmed: "boarding",
  in_air: "cabinWindow",
  flown: "toast",
  cancelled: "rampDusk",
};

/**
 * The top of a confirmation, after the sign-in screens: one of Univair's photographs in a
 * rounded panel, the moment in a large line (« Get ready, Jean. »), then where and when.
 * The owner gets the private link in the corner.
 */
export async function ConfirmationHero({
  c,
  firstName,
  shareUrl,
}: {
  c: ConfirmationDoc;
  firstName: string | null;
  shareUrl?: string;
}) {
  const t = await getTranslations("confirmation");
  const { day } = await clock();
  const headline =
    c.state === "confirmed"
      ? firstName
        ? t("hero.confirmed", { name: firstName })
        : t("hero.confirmedAnon")
      : c.state === "flown"
        ? t("hero.flown", { city: c.to.city })
        : t(`hero.${c.state}`);
  return (
    <header className="animate-rise theme-dark relative isolate mb-6 overflow-hidden rounded-2xl sm:mb-8">
      <Image
        src={scenes[HERO_SCENE[c.state]]}
        alt=""
        fill
        priority
        placeholder="blur"
        sizes="(min-width: 1280px) 1100px, 100vw"
        className={cn("animate-ken-burns -z-10 object-cover", c.state === "cancelled" && "grayscale")}
      />
      {/* Darker at the top for the corner, and at the foot for the words, as on the sign-in panel. */}
      <div className="absolute inset-x-0 top-0 -z-10 h-28 bg-gradient-to-b from-black/50 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
      <div className="absolute inset-y-0 left-0 -z-10 hidden w-2/3 bg-gradient-to-r from-black/55 to-transparent sm:block" />
      <div className="flex min-h-[320px] flex-col p-5 text-white sm:min-h-[380px] sm:p-8 lg:min-h-[420px] lg:p-10">
        <div className="flex items-start justify-between gap-3">
          <p className="pt-1.5 text-[13px] font-medium text-white/80">
            {t("title")} <span className="text-white/50">·</span> <span className="tabular">{c.code}</span>
          </p>
          {shareUrl && c.state !== "cancelled" ? (
            <ShareLinkButton url={shareUrl} city={c.to.city} date={day(c.departsAt, c.fromTimeZone)} />
          ) : null}
        </div>
        <div className="mt-auto pt-16">
          <h1 className="text-[36px] leading-[1.08] font-normal tracking-[-0.025em] text-balance sm:text-[52px] lg:text-[60px]">
            {headline}
          </h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 text-xl tracking-[-0.01em] sm:text-[26px]">
            <span>{c.from.city}</span>
            <span className="text-white/60" aria-hidden>
              →
            </span>
            <span className="sr-only"> → </span>
            <span>{c.to.city}</span>
          </p>
          <p className="mt-2 text-sm text-white/75 first-letter:uppercase sm:text-[15px]">
            {day(c.departsAt, c.fromTimeZone)}
          </p>
        </div>
      </div>
    </header>
  );
}

/**
 * The people who answer, as on the sign-in screens: their faces and names, then call, text
 * and (for the owner) write in the portal. Never a department name nobody knows.
 */
export async function TeamCard({ phone, writeHref }: { phone: string; writeHref?: Route }) {
  const t = await getTranslations("confirmation.team");
  const locale = await getLocale();
  const people = team.slice(0, 3);
  const first = (name: string) => name.split(" ")[0]!;
  return (
    <section aria-labelledby="team-title" className="bg-surface border-border shadow-card rounded-xl border p-5">
      <div className="flex items-center gap-3">
        <span className="flex shrink-0 -space-x-2.5" aria-hidden>
          {people.map((person) => (
            <Image
              key={person.key}
              src={person.photo}
              alt=""
              width={40}
              height={40}
              className="ring-surface size-10 rounded-full object-cover ring-2"
            />
          ))}
        </span>
        <div className="min-w-0">
          <h2 id="team-title" className="text-[15px] leading-6 font-medium">
            {t("title")}
          </h2>
          <p className="text-muted text-[13px] leading-snug">
            {t("names", {
              first: first(people[0]!.name),
              second: first(people[1]!.name),
              third: first(people[2]!.name),
            })}
          </p>
        </div>
      </div>
      <p className="text-muted mt-3 text-[13px] leading-relaxed">{t("body")}</p>
      {phone ? (
        <p className="tabular mt-3 text-[22px] leading-7 tracking-[-0.01em]">{formatPhone(phone, locale)}</p>
      ) : null}
      <div className="mt-4 grid grid-cols-2 gap-2">
        {phone ? (
          <>
            <Button asChild>
              <a href={telHref(phone)}>
                <Phone aria-hidden />
                {t("call")}
              </a>
            </Button>
            <Button asChild variant="secondary">
              <a href={`sms:${telHref(phone).replace(/^tel:/, "")}`}>
                <MessageSquareText aria-hidden />
                {t("text")}
              </a>
            </Button>
          </>
        ) : null}
        {writeHref ? (
          <Button asChild variant="ghost" className="text-accent col-span-2">
            <Link href={writeHref}>
              <MessageCircle aria-hidden />
              {t("write")}
            </Link>
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The summary beside the sheet, as Mercury puts the amount beside an invoice: the state, the
 * departure time large, the facts under it, then what can be done with it.
 */
export async function ConfirmationSummary({ c, calendarHref }: { c: ConfirmationDoc; calendarHref: string | null }) {
  const t = await getTranslations("confirmation.summary");
  const { time, zone, shortDay, day, locale } = await clock();
  const lands = landsAt(c);
  const cancelled = c.state === "cancelled";
  return (
    <>
      <section aria-label={t("label")} className="bg-surface border-border shadow-card rounded-xl border p-5">
        <ConfirmationBadge state={c.state} />
        <p className="text-muted mt-4 text-[13px] font-medium">{t("departs")}</p>
        <p
          className={cn(
            "tabular mt-1 text-[32px] leading-10 tracking-[-0.02em]",
            cancelled && "text-muted line-through",
          )}
        >
          {time(c.departsAt, c.fromTimeZone)}{" "}
          <span className="text-muted text-base tracking-normal">{zone(c.departsAt, c.fromTimeZone)}</span>
        </p>
        <p className="text-muted mt-1 text-[13px] first-letter:uppercase">
          {shortDay(c.departsAt, c.fromTimeZone)} · {c.from.city}
        </p>
        <dl className="border-border mt-4 flex flex-col gap-2 border-t pt-4 text-sm">
          {lands ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{c.arrivesAt ? t("lands") : t("landsAbout")}</dt>
              <dd className="tabular text-right">
                {time(lands, c.toTimeZone)} {zone(lands, c.toTimeZone)}
              </dd>
            </div>
          ) : null}
          {c.minutes ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("flightTime")}</dt>
              <dd className="tabular text-right">{formatHours(c.minutes, locale)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t("code")}</dt>
            <dd className="tabular text-right font-medium">{c.code}</dd>
          </div>
        </dl>
        {calendarHref && c.state === "confirmed" ? (
          <Button asChild variant="secondary" className="mt-5 w-full">
            <a href={calendarHref} download>
              <CalendarPlus aria-hidden />
              {t("addToCalendar")}
            </a>
          </Button>
        ) : null}
      </section>
      {cancelled ? (
        <div role="note" className="bg-surface-muted rounded-xl px-4 py-3.5 text-sm">
          <p className="font-medium">{t("cancelled")}</p>
          <p className="text-muted mt-0.5">{c.cancelReason ?? t("cancelledNoReason")}</p>
        </div>
      ) : c.state === "flown" ? (
        <div role="note" className="bg-success/8 rounded-xl px-4 py-3.5 text-sm">
          {t("flown", { date: day(lands ?? c.departsAt, c.toTimeZone) })}
        </div>
      ) : null}
    </>
  );
}

/**
 * The confirmation itself, as a clean sheet like the portal's invoices: who issued it and its
 * code, who booked it and when, the leg, the details in rows, the route, what to bring, and
 * who to call. The same sheet for the owner and for whoever they send it to.
 */
export async function ConfirmationSheet({ c, phone }: { c: ConfirmationDoc; phone: string }) {
  const t = await getTranslations("confirmation.sheet");
  const { time, zone, day, locale } = await clock();
  const lands = landsAt(c);
  const cancelled = c.state === "cancelled";
  const ahead = c.state === "confirmed";
  const tone = ahead || c.state === "in_air" ? "lime" : "ink";
  const fboQuery = [c.fboName, c.fboAddress].filter(Boolean).join(", ");

  return (
    <article
      aria-label={t("label")}
      className="bg-surface border-border shadow-card min-w-0 rounded-xl border px-5 py-6 sm:px-10 sm:py-10"
    >
      <header className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="bg-surface-muted flex size-10 shrink-0 items-center justify-center rounded-lg" aria-hidden>
            <Star className="text-text h-3.5 w-auto" />
          </span>
          <div className="min-w-0">
            <p className="font-medium">{t("issuer")}</p>
            <p className="text-muted text-[13px]">{t("document")}</p>
          </div>
        </div>
        <div className="sm:text-right">
          <p className="text-muted text-[13px]">{t("label")}</p>
          <p className="tabular mt-1 text-xl tracking-[-0.01em] whitespace-nowrap">{c.code}</p>
        </div>
      </header>

      <dl className="border-border mt-8 grid grid-cols-2 gap-5 border-t pt-6 text-sm sm:grid-cols-3">
        {c.ownerName ? (
          <div className="col-span-2 min-w-0 sm:col-span-1">
            <dt className="text-muted text-[13px]">{t("bookedBy")}</dt>
            <dd className="mt-1 font-medium">{c.ownerName}</dd>
          </div>
        ) : null}
        <div className="min-w-0">
          <dt className="text-muted text-[13px]">{t("date")}</dt>
          <dd className="mt-1 first-letter:uppercase">{day(c.departsAt, c.fromTimeZone)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted text-[13px]">{t("status")}</dt>
          <dd className="mt-1">
            <ConfirmationBadge state={c.state} />
          </dd>
        </div>
      </dl>

      {/* The leg: local times large, codes and zones under, the flight time between. */}
      <section aria-labelledby="sheet-itinerary" className="border-border mt-8 border-t pt-6">
        <h2 id="sheet-itinerary" className="text-[15px] leading-6 font-medium">
          {t("itinerary")}
        </h2>
        <div className="mt-5 grid grid-cols-[minmax(0,auto)_minmax(2.5rem,1fr)_minmax(0,auto)] items-center gap-4 sm:gap-6">
          <div className="min-w-0">
            <p
              className={cn(
                "tabular text-2xl leading-8 tracking-[-0.01em] sm:text-[28px] sm:leading-9",
                cancelled && "text-muted line-through",
              )}
            >
              {time(c.departsAt, c.fromTimeZone)}
            </p>
            <p className="mt-1.5 flex items-center gap-2 text-sm">
              <span className="sr-only">{c.from.icao}</span>
              <span aria-hidden>
                <FlapCode code={c.from.icao} tone={tone} muted={cancelled} />
              </span>
              <span className="text-muted hidden sm:inline">{zone(c.departsAt, c.fromTimeZone)}</span>
            </p>
          </div>
          <div className="flex min-w-0 flex-col items-center gap-1.5" aria-hidden>
            <span className="text-muted text-xs whitespace-nowrap">
              {c.minutes ? formatHours(c.minutes, locale) : " "}
            </span>
            <div className="flex w-full items-center gap-1.5">
              <span className="border-muted size-1.5 shrink-0 rounded-full border" />
              <span className="bg-border h-px flex-1" />
              <Plane className="text-muted size-3.5 shrink-0 rotate-45" strokeWidth={1.75} />
              <span className="bg-border h-px flex-1" />
              <span className="bg-muted size-1.5 shrink-0 rounded-full" />
            </div>
            <span className="text-muted text-xs whitespace-nowrap">{t("direct")}</span>
          </div>
          <div className="min-w-0 text-right">
            <p
              className={cn(
                "tabular text-2xl leading-8 tracking-[-0.01em] sm:text-[28px] sm:leading-9",
                cancelled && "text-muted line-through",
              )}
            >
              {lands ? time(lands, c.toTimeZone) : "—"}
            </p>
            <p className="mt-1.5 flex items-center justify-end gap-2 text-sm">
              <span className="sr-only">{c.to.icao}</span>
              {lands ? <span className="text-muted hidden sm:inline">{zone(lands, c.toTimeZone)}</span> : null}
              <span aria-hidden>
                <FlapCode code={c.to.icao} tone={tone} muted={cancelled} align="end" />
              </span>
            </p>
          </div>
        </div>
        <ol className="bg-sidebar border-border mt-6 rounded-lg border px-4 py-4 sm:px-5">
          <Stop
            label={t("departure")}
            place={c.from.name}
            city={c.from.city}
            when={`${time(c.departsAt, c.fromTimeZone)} ${zone(c.departsAt, c.fromTimeZone)}`}
          />
          <Stop
            last
            label={t("arrival")}
            place={c.to.name}
            city={c.to.city}
            when={lands ? `${time(lands, c.toTimeZone)} ${zone(lands, c.toTimeZone)}` : null}
          />
        </ol>
      </section>

      <section aria-labelledby="sheet-details" className="border-border mt-8 border-t pt-6">
        <h2 id="sheet-details" className="text-[15px] leading-6 font-medium">
          {t("details")}
        </h2>
        <dl className="divide-border mt-2 divide-y text-sm">
          <Row
            label={t("aircraft")}
            media={
              <span className="bg-surface-muted border-border relative block size-10 overflow-hidden rounded-lg border">
                <Image
                  src={c.photoUrl ?? aircraftPhoto(c.model)}
                  unoptimized={Boolean(c.photoUrl)}
                  alt=""
                  fill
                  sizes="40px"
                  className="object-cover"
                />
              </span>
            }
          >
            <span className="block font-medium">{c.registration}</span>
            <span className="text-muted block text-[13px]">{c.model}</span>
          </Row>
          <Row
            label={t("captain")}
            media={
              c.pilotName ? (
                <Avatar name={c.pilotName} image={c.pilotImage} className="size-10" />
              ) : (
                <Glyph>
                  <Users className="size-4" />
                </Glyph>
              )
            }
          >
            {c.pilotName ? (
              <span className="font-medium">{c.pilotName}</span>
            ) : (
              <span className="text-muted">{t("captainTbc")}</span>
            )}
          </Row>
          {c.passengers ? (
            <Row
              label={t("passengers")}
              media={
                <Glyph>
                  <Users className="size-4" />
                </Glyph>
              }
            >
              <span className="font-medium">{t("passengerCount", { count: c.passengers })}</span>
            </Row>
          ) : null}
          <Row
            label={t("meetAt")}
            media={
              <Glyph>
                <MapPin className="size-4" />
              </Glyph>
            }
          >
            <span className="block font-medium">{c.fboName ?? c.from.name}</span>
            {c.fboAddress ? (
              <span className="text-muted block text-[13px]">{c.fboAddress}</span>
            ) : !c.fboName ? (
              <span className="text-muted block text-[13px]">{t("fboTbc")}</span>
            ) : null}
            {fboQuery && !cancelled ? (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fboQuery)}`}
                target="_blank"
                rel="noreferrer"
                className="text-accent mt-1 inline-flex items-center gap-1 text-[13px] font-medium hover:underline"
              >
                {t("directions")}
              </a>
            ) : null}
          </Row>
          {ahead ? (
            <Row
              label={t("beThere")}
              media={
                <Glyph>
                  <Plane className="size-4" />
                </Glyph>
              }
            >
              <span className="tabular block font-medium">
                {time(new Date(c.departsAt.getTime() - EARLY_MS), c.fromTimeZone)} {zone(c.departsAt, c.fromTimeZone)}
              </span>
              <span className="text-muted block text-[13px]">{t("beThereHint")}</span>
            </Row>
          ) : null}
        </dl>
      </section>

      {c.route ? (
        <section aria-labelledby="sheet-route" className="border-border mt-6 border-t pt-6">
          <h2 id="sheet-route" className="text-[15px] leading-6 font-medium">
            {t("route")}
          </h2>
          <div className="border-border bg-surface-sunken relative mt-4 h-56 overflow-hidden rounded-lg border sm:h-72">
            <RouteMap route={c.route} label={t("mapLabel", { from: c.from.city, to: c.to.city })} />
          </div>
        </section>
      ) : null}

      {!cancelled ? (
        <section aria-labelledby="sheet-before" className="border-border mt-8 border-t pt-6">
          <h2 id="sheet-before" className="text-[15px] leading-6 font-medium">
            {t("before")}
          </h2>
          <ul className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 text-sm sm:grid-cols-2">
            <Tip icon={<IdCard />} title={c.international ? t("passports") : t("photoId")}>
              {c.international ? t("passportsBody") : t("photoIdBody")}
            </Tip>
            <Tip icon={<Briefcase />} title={t("bags")}>
              {t("bagsBody")}
            </Tip>
            <Tip icon={<RefreshCw />} title={t("changes")}>
              {t("changesBody")}
            </Tip>
            <Tip icon={<Bell />} title={t("updates")}>
              {t("updatesBody")}
            </Tip>
          </ul>
        </section>
      ) : null}

      <footer className="border-border text-muted mt-8 flex flex-col gap-1 border-t pt-6 text-[13px] sm:flex-row sm:items-center sm:justify-between">
        <p>
          {t("questions")}{" "}
          {phone ? (
            <a href={telHref(phone)} className="text-text font-medium hover:underline">
              {t("dispatch", { phone: formatPhone(phone, locale) })}
            </a>
          ) : (
            <span className="text-text font-medium">{t("dispatchNoPhone")}</span>
          )}
        </p>
        <p className="tabular">{c.code}</p>
      </footer>
    </article>
  );
}

function Glyph({ children }: { children: ReactNode }) {
  return (
    <span className="bg-surface-muted text-muted flex size-10 items-center justify-center rounded-full" aria-hidden>
      {children}
    </span>
  );
}

/** One line of the details: a photo or glyph, the label small above, the value. */
function Row({ label, media, children }: { label: string; media: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="shrink-0">{media}</div>
      <div className="min-w-0 flex-1">
        <dt className="text-muted text-xs">{label}</dt>
        <dd className="mt-0.5 min-w-0 break-words">{children}</dd>
      </div>
    </div>
  );
}

function Tip({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="text-muted mt-0.5 shrink-0 [&_svg]:size-4 [&_svg]:stroke-[1.75]" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="text-muted mt-0.5 text-[13px] leading-relaxed">{children}</p>
      </div>
    </li>
  );
}

/** A stop on the itinerary's line, as on the flight page. */
function Stop({
  label,
  place,
  city,
  when,
  last = false,
}: {
  label: string;
  place: string;
  city: string;
  when: string | null;
  last?: boolean;
}) {
  return (
    <li className="relative flex gap-4 pb-5 last:pb-0">
      {!last ? <span className="bg-border absolute top-3 bottom-0 left-[5px] w-px" aria-hidden /> : null}
      <span
        className={cn(
          "border-accent relative mt-1.5 size-[11px] shrink-0 rounded-full border-2",
          last ? "bg-accent" : "bg-surface",
        )}
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 items-baseline justify-between gap-x-4">
        <div className="min-w-0 flex-1">
          <p className="text-muted text-xs">{label}</p>
          <p className="mt-0.5 text-sm font-medium">{place}</p>
          {!place.includes(city) ? <p className="text-muted text-[13px]">{city}</p> : null}
        </div>
        {when ? <p className="tabular shrink-0 text-right text-sm whitespace-nowrap">{when}</p> : null}
      </div>
    </li>
  );
}
