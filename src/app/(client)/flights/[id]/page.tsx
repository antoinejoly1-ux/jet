import {
  Building2,
  CalendarPlus,
  ChevronLeft,
  CircleSlash,
  ExternalLink,
  FileText,
  MapPin,
  MessageCircle,
  Phone,
  Plane,
  Radar,
  Timer,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { RouteLabel, routeText } from "@/components/flights/route-label";
import { FlapCode } from "@/components/flights/route-codes";
import { RouteMap } from "@/components/tracking/route-map";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { airport } from "@/lib/airports";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatHours } from "@/lib/format";
import { telHref } from "@/lib/phone";
import { NotFoundError } from "@/lib/services/errors";
import { getOwnerFlightDetail } from "@/lib/services/flight-detail";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("flights") };
}

/** Where to follow the aircraft live, by its registration. */
const trackingUrl = (registration: string) =>
  `https://flightaware.com/live/flight/${encodeURIComponent(registration.replace(/-/g, ""))}`;

/**
 * One of the owner's flights, as a trip page (TravelPerk). Before the flight
 * it is the day of travel: the leg in each airport's own time, then what to
 * do (call, write, add it to the calendar, follow it live once it's in the
 * air), then who flies it and where to meet the aircraft. Once flown, the
 * same page keeps the record: flight time, pilot, invoice.
 */
export default async function OwnerFlightPage({ params }: PageProps<"/flights/[id]">) {
  const viewer = await requireAccess();
  const { id } = await params;
  const t = await getTranslations("ownerFlightDetail");
  const format = await getFormatter();
  const locale = await getLocale();
  const {
    flight,
    photoUrl,
    route,
    inAir,
    fromTimeZone,
    toTimeZone,
    pilotName,
    pilotImage,
    reportedMinutes,
    invoiceId,
  } = await getOwnerFlightDetail(db, viewer, id).catch((e) =>
    e instanceof NotFoundError ? notFound() : Promise.reject(e),
  );
  const day = (d: Date, timeZone: string) =>
    format.dateTime(d, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone });
  const time = (d: Date, timeZone: string) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone });
  const zone = (d: Date, timeZone: string) =>
    format.dateTime(d, { timeZoneName: "short", timeZone }).split(" ").at(-1) ?? "";
  /** « 12:12 p.m. in Montréal », under a time kept in another zone. */
  const home = (d: Date, timeZone: string) =>
    time(d, timeZone) === time(d, OPERATOR_TIME_ZONE) ? null : t("homeTime", { time: time(d, OPERATOR_TIME_ZONE) });
  const minutes =
    reportedMinutes ??
    flight.flightMinutes ??
    (flight.arrivesAt ? Math.round((flight.arrivesAt.getTime() - flight.departsAt.getTime()) / 60_000) : null);
  const from = airport(flight.fromAirport);
  const to = airport(flight.toAirport);
  const cancelled = flight.status === "cancelled";
  const ahead = flight.status === "scheduled";
  const phone = env.OPERATOR_PHONE;

  // Ahead or in the air: the tiles light up; flown: the accent on grey.
  const flapTone = ahead || inAir ? "lime" : "ink";
  const status = <StatusBadge kind="flight" status={inAir ? "in_flight" : flight.status} />;

  const fboQuery = [flight.fboName, flight.fboAddress].filter(Boolean).join(", ");

  return (
    <>
      <Link
        href="/flights"
        className="text-muted hover:text-text mb-3 -ml-1 inline-flex h-9 items-center gap-1 text-sm transition-colors"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>

      <header className="animate-rise mb-5 flex items-start gap-4 sm:mb-6 sm:items-center sm:gap-5">
        <span className="bg-surface-muted border-border relative size-12 shrink-0 overflow-hidden rounded-xl border sm:size-14">
          <Image
            src={photoUrl ?? aircraftPhoto(flight.model)}
            unoptimized={Boolean(photoUrl)}
            alt=""
            fill
            sizes="56px"
            className="object-cover"
          />
        </span>
        <div className="min-w-0 flex-1">
          <h1
            className={cn(
              "text-[26px] leading-8 font-normal tracking-[-0.015em] text-balance sm:text-[28px] sm:leading-9",
              cancelled && "text-muted line-through",
            )}
          >
            <RouteLabel from={flight.fromAirport} to={flight.toAirport} codes={false} />
          </h1>
          <p className="text-muted mt-1 text-sm first-letter:uppercase">
            {day(flight.departsAt, fromTimeZone)} · <span className="whitespace-nowrap">{flight.registration}</span>
          </p>
        </div>
      </header>

      {cancelled ? (
        <div
          role="status"
          className="border-border bg-surface-muted mb-5 flex items-start gap-3 rounded-xl border px-4 py-3.5 text-sm sm:mb-6"
        >
          <CircleSlash className="text-muted mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">{t("cancelledTitle")}</p>
            <p className="text-muted mt-0.5">
              {flight.cancelReason ? t("cancelledReason", { reason: flight.cancelReason }) : t("cancelledBody")}
            </p>
          </div>
        </div>
      ) : null}

      {/* What to do about it, within thumb's reach: two columns on a phone, one row from `sm`. */}
      {ahead ? (
        <nav
          aria-label={t("actions")}
          className="animate-rise mb-5 grid grid-cols-2 gap-2 sm:mb-6 sm:flex sm:flex-wrap"
        >
          {inAir ? (
            <Button asChild className="col-span-2 sm:col-span-1">
              <a href={trackingUrl(flight.registration)} target="_blank" rel="noreferrer">
                <Radar aria-hidden />
                {t("followLive")}
                <ExternalLink className="opacity-60" aria-hidden />
              </a>
            </Button>
          ) : null}
          {phone ? (
            <Button asChild variant={inAir ? "secondary" : "primary"}>
              <a href={telHref(phone)}>
                <Phone aria-hidden />
                {t("callTeam")}
              </a>
            </Button>
          ) : null}
          <Button asChild variant="secondary">
            <Link href="/messages">
              <MessageCircle aria-hidden />
              {t("message")}
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <a href={`/flights/${flight.id}/calendar`} download>
              <CalendarPlus aria-hidden />
              {t("addToCalendar")}
            </a>
          </Button>
          <Button asChild variant="secondary" className={cn(!phone && "col-span-2 sm:col-span-1")}>
            <Link href={`/flights/${flight.id}/confirmation`}>
              <FileText aria-hidden />
              {t("confirmation")}
            </Link>
          </Button>
        </nav>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="min-w-0 p-0 sm:p-0 lg:col-start-1">
          <h2 className="px-5 pt-5 text-[15px] leading-6 font-medium sm:px-6 sm:pt-6">{t("itinerary")}</h2>
          {/* The leg as a boarding pass: local times large, codes and zones under, the flight time between. */}
          <div className="grid grid-cols-[minmax(0,auto)_minmax(3rem,1fr)_minmax(0,auto)] items-center gap-4 px-5 pt-5 pb-6 sm:gap-6 sm:px-6">
            <div className="min-w-0">
              <p className="tabular text-2xl leading-8 font-normal tracking-[-0.01em] sm:text-[28px] sm:leading-9">
                {time(flight.departsAt, fromTimeZone)}
              </p>
              <p className="mt-1.5 flex items-center gap-2 text-sm">
                <span className="sr-only">{flight.fromAirport}</span>
                <span aria-hidden>
                  <FlapCode code={flight.fromAirport} tone={flapTone} muted={cancelled} />
                </span>
                <span className="text-muted">{zone(flight.departsAt, fromTimeZone)}</span>
              </p>
            </div>
            <div className="flex min-w-0 flex-col items-center gap-1.5" aria-hidden>
              <span className="text-muted text-xs whitespace-nowrap">
                {minutes != null ? formatHours(minutes, locale) : " "}
              </span>
              <div className="flex w-full items-center gap-1.5">
                <span className="border-muted size-1.5 shrink-0 rounded-full border" />
                <span className="bg-border h-px flex-1" />
                <Plane className="text-muted size-3.5 shrink-0 rotate-45" strokeWidth={1.75} />
                <span className="bg-border h-px flex-1" />
                <span className="bg-muted size-1.5 shrink-0 rounded-full" />
              </div>
              <span className="text-muted text-xs">{t("direct")}</span>
            </div>
            <div className="min-w-0 text-right">
              <p className="tabular text-2xl leading-8 font-normal tracking-[-0.01em] sm:text-[28px] sm:leading-9">
                {flight.arrivesAt ? time(flight.arrivesAt, toTimeZone) : "—"}
              </p>
              <p className="mt-1.5 flex items-center justify-end gap-2 text-sm">
                <span className="sr-only">{flight.toAirport}</span>
                {flight.arrivesAt ? <span className="text-muted">{zone(flight.arrivesAt, toTimeZone)}</span> : null}
                <span aria-hidden>
                  <FlapCode code={flight.toAirport} tone={flapTone} muted={cancelled} align="end" />
                </span>
              </p>
            </div>
          </div>
          {/* The two stops, as an itinerary's timeline, each in its own local time. */}
          <ol className="border-border bg-sidebar rounded-b-xl border-t px-5 py-5 sm:px-6">
            <Stop
              label={t("departure")}
              place={from?.name ?? flight.fromAirport}
              city={from?.city}
              when={`${time(flight.departsAt, fromTimeZone)} ${zone(flight.departsAt, fromTimeZone)}`}
              home={home(flight.departsAt, fromTimeZone)}
            />
            <Stop
              last
              label={t("arrival")}
              place={to?.name ?? flight.toAirport}
              city={to?.city}
              when={
                flight.arrivesAt ? `${time(flight.arrivesAt, toTimeZone)} ${zone(flight.arrivesAt, toTimeZone)}` : null
              }
              home={flight.arrivesAt ? home(flight.arrivesAt, toTimeZone) : null}
            />
          </ol>
        </Card>

        {/* Beside the leg on a desktop, right under it on a phone: who, what and where to meet. */}
        <Card className="self-start lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <CardHeader title={ahead ? t("trip") : t("details")} actions={status} className="mb-2" />
          <dl className="divide-border divide-y text-sm">
            <Row
              label={t("pilot")}
              media={
                pilotName ? (
                  <Avatar name={pilotName} image={pilotImage} className="size-10" />
                ) : (
                  <Glyph>
                    <Users className="size-4" />
                  </Glyph>
                )
              }
            >
              {pilotName ? (
                <>
                  <span className="block font-medium">{t("captain", { name: pilotName })}</span>
                  <span className="text-muted block text-[13px]">{t("pilotInCommand")}</span>
                </>
              ) : (
                <span className="text-muted">{t("pilotTbc")}</span>
              )}
            </Row>
            <Row
              label={t("aircraft")}
              media={
                <span className="bg-surface-muted border-border relative block size-10 overflow-hidden rounded-lg border">
                  <Image
                    src={photoUrl ?? aircraftPhoto(flight.model)}
                    unoptimized={Boolean(photoUrl)}
                    alt=""
                    fill
                    sizes="40px"
                    className="object-cover"
                  />
                </span>
              }
            >
              <span className="block font-medium">{flight.registration}</span>
              <span className="text-muted block text-[13px]">{flight.model}</span>
            </Row>
            {ahead ? (
              <Row
                label={t("meetAt")}
                media={
                  <Glyph>
                    <Building2 className="size-4" />
                  </Glyph>
                }
              >
                <span className="block font-medium">{flight.fboName ?? from?.name ?? flight.fromAirport}</span>
                {flight.fboAddress ? (
                  <span className="text-muted block text-[13px]">{flight.fboAddress}</span>
                ) : !flight.fboName ? (
                  <span className="text-muted block text-[13px]">{t("fboTbc")}</span>
                ) : null}
                {fboQuery ? (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fboQuery)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent mt-1 inline-flex items-center gap-1 text-[13px] font-medium hover:underline"
                  >
                    <MapPin className="size-3.5" aria-hidden />
                    {t("directions")}
                  </a>
                ) : null}
              </Row>
            ) : null}
            {flight.passengers ? (
              <Row
                label={t("passengers")}
                media={
                  <Glyph>
                    <Users className="size-4" />
                  </Glyph>
                }
              >
                <span className="font-medium">{t("passengerCount", { count: flight.passengers })}</span>
              </Row>
            ) : null}
            <Row
              label={t("flightTime")}
              media={
                <Glyph>
                  <Timer className="size-4" />
                </Glyph>
              }
            >
              <span className="tabular">{minutes != null ? formatHours(minutes, locale) : "—"}</span>
              {flight.status === "scheduled" && minutes != null ? (
                <span className="text-muted"> · {t("planned")}</span>
              ) : null}
            </Row>
          </dl>
          {invoiceId || !ahead ? (
            <div className="border-border mt-2 flex flex-col gap-2 border-t pt-5">
              {invoiceId ? (
                <Button asChild variant="outline" className="w-full">
                  <Link href={`/invoices/${invoiceId}`}>
                    <FileText aria-hidden />
                    {t("invoice")}
                  </Link>
                </Button>
              ) : null}
              {!ahead ? (
                <Button asChild variant="ghost" className="text-accent w-full">
                  <Link href="/messages">
                    <MessageCircle aria-hidden />
                    {t("question")}
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : null}
        </Card>

        <Card className="min-w-0 p-0 sm:p-0 lg:col-start-1">
          <h2 className="px-5 pt-5 text-[15px] leading-6 font-medium sm:px-6">{t("map")}</h2>
          <div className="border-border bg-surface-sunken relative m-2 mt-4 h-64 overflow-hidden rounded-lg border sm:h-80 lg:h-[380px]">
            {route ? (
              <RouteMap route={route} label={routeText(flight.fromAirport, flight.toAirport)} />
            ) : (
              <p className="text-muted flex h-full items-center justify-center text-sm">{t("noMap")}</p>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

/** A round tile for a row that has no photo. */
function Glyph({ children }: { children: ReactNode }) {
  return (
    <span className="bg-surface-muted text-muted flex size-10 items-center justify-center rounded-full" aria-hidden>
      {children}
    </span>
  );
}

/** One line of the trip card: a photo or glyph, the label small above, the value. */
function Row({ label, media, children }: { label: string; media?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      {media ? <div className="shrink-0">{media}</div> : null}
      <div className="min-w-0 flex-1">
        <dt className="text-muted text-xs">{label}</dt>
        <dd className="mt-0.5 min-w-0 break-words">{children}</dd>
      </div>
    </div>
  );
}

/** A stop on the itinerary's line: a dot, what it is, the airport, its local time and, if it differs, Montréal's. */
function Stop({
  label,
  place,
  city,
  when,
  home,
  last = false,
}: {
  label: string;
  place: string;
  city?: string | null;
  when: string | null;
  home?: string | null;
  last?: boolean;
}) {
  return (
    <li className="relative flex gap-4 pb-5 last:pb-0">
      {!last ? <span className="bg-border absolute top-3 bottom-0 left-[5px] w-px" aria-hidden /> : null}
      <span
        className={`relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 ${last ? "border-accent bg-accent" : "border-accent bg-surface"}`}
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 items-baseline justify-between gap-x-4">
        <div className="min-w-0 flex-1">
          <p className="text-muted text-xs">{label}</p>
          <p className="mt-0.5 text-sm font-medium">{place}</p>
          {city && !place.includes(city) ? <p className="text-muted text-[13px]">{city}</p> : null}
        </div>
        {when ? (
          <div className="shrink-0 text-right">
            <p className="tabular text-sm whitespace-nowrap">{when}</p>
            {home ? <p className="text-muted tabular text-[13px]">{home}</p> : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
