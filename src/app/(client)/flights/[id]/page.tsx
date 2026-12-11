import { ChevronLeft, FileText, MessageCircle, Plane } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { RouteLabel, routeText } from "@/components/flights/route-label";
import { RouteMap } from "@/components/tracking/route-map";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { LiveDot } from "@/components/ui/live-dot";
import { Person } from "@/components/ui/person";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { airport } from "@/lib/airports";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours } from "@/lib/format";
import { NotFoundError } from "@/lib/services/errors";
import { getOwnerFlightDetail } from "@/lib/services/flight-detail";
import { OPERATOR_TIME_ZONE } from "@/lib/time";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("flights") };
}

const STATUS_TONE = { scheduled: "accent", completed: "success", cancelled: "neutral" } as const;

/**
 * One of the owner's flights, as a trip page (TravelPerk): the route as the
 * title, the leg with its times set large, the route on a map, and the
 * details (pilot, flight time, invoice) in a card beside it.
 */
export default async function OwnerFlightPage({ params }: PageProps<"/flights/[id]">) {
  const viewer = await requireAccess();
  const { id } = await params;
  const t = await getTranslations("ownerFlightDetail");
  const tf = await getTranslations("flights");
  const format = await getFormatter();
  const locale = await getLocale();
  const { flight, photoUrl, route, inAir, pilotName, pilotImage, reportedMinutes, invoiceId } =
    await getOwnerFlightDetail(db, viewer, id).catch((e) =>
      e instanceof NotFoundError ? notFound() : Promise.reject(e),
    );
  const day = (d: Date) =>
    format.dateTime(d, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: OPERATOR_TIME_ZONE,
    });
  const time = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: OPERATOR_TIME_ZONE });
  const zone = (d: Date) =>
    format.dateTime(d, { timeZoneName: "short", timeZone: OPERATOR_TIME_ZONE }).split(" ").at(-1);
  const minutes =
    reportedMinutes ??
    flight.flightMinutes ??
    (flight.arrivesAt ? Math.round((flight.arrivesAt.getTime() - flight.departsAt.getTime()) / 60_000) : null);
  const from = airport(flight.fromAirport);
  const to = airport(flight.toAirport);
  const cancelled = flight.status === "cancelled";

  const status = inAir ? (
    <Badge tone="success" className="gap-1.5">
      <LiveDot className="size-2" />
      {t("inAir")}
    </Badge>
  ) : (
    <Badge tone={STATUS_TONE[flight.status]}>{tf(`statuses.${flight.status}`)}</Badge>
  );

  return (
    <>
      <Link
        href="/flights"
        className="text-muted hover:text-text mb-3 -ml-1 inline-flex h-9 items-center gap-1 text-sm transition-colors"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>

      <header className="animate-rise mb-6 flex items-start gap-4 sm:mb-8 sm:items-center sm:gap-5">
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
            className={`text-[26px] leading-8 font-normal tracking-[-0.015em] text-balance sm:text-[28px] sm:leading-9 ${cancelled ? "text-muted line-through" : ""}`}
          >
            <RouteLabel from={flight.fromAirport} to={flight.toAirport} codes={false} />
          </h1>
          <p className="text-muted mt-1 text-sm first-letter:uppercase">
            {day(flight.departsAt)} · <span className="whitespace-nowrap">{flight.registration}</span>
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card className="p-0 sm:p-0">
            <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
              <h2 className="text-[15px] leading-6 font-medium">{t("itinerary")}</h2>
              <div className="lg:hidden">{status}</div>
            </div>
            {/* The leg as a boarding pass: times large, codes under, the flight time on the line between. */}
            <div className="grid grid-cols-[minmax(0,auto)_minmax(3rem,1fr)_minmax(0,auto)] items-center gap-4 px-5 pt-5 pb-6 sm:gap-6 sm:px-6">
              <div className="min-w-0">
                <p className="tabular text-2xl leading-8 font-normal tracking-[-0.01em] sm:text-[28px] sm:leading-9">
                  {time(flight.departsAt)}
                </p>
                <p className="mt-0.5 text-sm font-medium">{flight.fromAirport}</p>
              </div>
              <div className="flex min-w-0 flex-col items-center gap-1.5" aria-hidden>
                <span className="text-muted text-xs whitespace-nowrap">
                  {minutes != null ? formatHours(minutes, locale) : "\u00a0"}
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
                  {flight.arrivesAt ? time(flight.arrivesAt) : "—"}
                </p>
                <p className="mt-0.5 text-sm font-medium">{flight.toAirport}</p>
              </div>
            </div>
            {/* The two stops, as an itinerary's timeline. */}
            <ol className="border-border bg-sidebar rounded-b-xl border-t px-5 py-5 sm:px-6">
              <Stop
                label={t("departure")}
                place={from?.name ?? flight.fromAirport}
                city={from?.city}
                when={`${time(flight.departsAt)} ${zone(flight.departsAt) ?? ""}`}
              />
              <Stop
                last
                label={t("arrival")}
                place={to?.name ?? flight.toAirport}
                city={to?.city}
                when={flight.arrivesAt ? `${time(flight.arrivesAt)} ${zone(flight.arrivesAt) ?? ""}` : null}
              />
            </ol>
          </Card>

          <Card className="p-0 sm:p-0">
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

        <Card className="self-start">
          <CardHeader title={t("details")} className="mb-2" />
          <dl className="divide-border divide-y text-sm">
            <Fact label={t("status")}>{status}</Fact>
            <Fact label={t("aircraft")}>
              <span className="font-medium">{flight.registration}</span>
              <span className="text-muted block text-[13px]">{flight.model}</span>
            </Fact>
            <Fact label={t("flightTime")}>
              <span className="tabular">{minutes != null ? formatHours(minutes, locale) : "—"}</span>
              {flight.status === "scheduled" && minutes != null ? (
                <span className="text-muted"> · {t("planned")}</span>
              ) : null}
            </Fact>
            {pilotName ? (
              <Fact label={t("pilot")}>
                <Person name={pilotName} image={pilotImage} />
              </Fact>
            ) : null}
          </dl>
          <div className="border-border mt-2 flex flex-col gap-2 border-t pt-5">
            {invoiceId ? (
              <Button asChild variant="outline" className="w-full">
                <Link href={`/invoices/${invoiceId}`}>
                  <FileText aria-hidden />
                  {t("invoice")}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="ghost" className="text-accent w-full">
              <Link href="/messages">
                <MessageCircle aria-hidden />
                {t("question")}
              </Link>
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}

/** One line of the details card: the label on the left, the value on the right. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

/** A stop on the itinerary's line: a dot, what it is, the airport and the time. */
function Stop({
  label,
  place,
  city,
  when,
  last = false,
}: {
  label: string;
  place: string;
  city?: string | null;
  when: string | null;
  last?: boolean;
}) {
  return (
    <li className="relative flex gap-4 pb-5 last:pb-0">
      {!last ? <span className="bg-border absolute top-3 bottom-0 left-[5px] w-px" aria-hidden /> : null}
      <span
        className={`relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 ${last ? "border-accent bg-accent" : "border-accent bg-surface"}`}
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <div className="min-w-0">
          <p className="text-muted text-xs">{label}</p>
          <p className="mt-0.5 text-sm font-medium">{place}</p>
          {city && !place.includes(city) ? <p className="text-muted text-[13px]">{city}</p> : null}
        </div>
        {when ? <p className="tabular text-sm">{when}</p> : null}
      </div>
    </li>
  );
}
