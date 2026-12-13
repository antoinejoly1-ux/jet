import {
  ArrowLeft,
  CalendarPlus,
  Clock3,
  IdCard,
  Lock,
  Luggage,
  MapPin,
  MessageSquareText,
  Navigation,
  Phone,
  Plane,
  RefreshCw,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { Route } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LogoHorizontal, Star } from "@/components/brand/logo";
import { FlapCode } from "@/components/flights/route-codes";
import { LocaleToggle } from "@/components/shell/locale-toggle";
import { RouteMap } from "@/components/tracking/route-map";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { formatHours } from "@/lib/format";
import { formatPhone, telHref } from "@/lib/phone";
import type { ConfirmationDoc } from "@/lib/services/confirmation";
import { cn } from "@/lib/utils";
import { CopyButton, ShareCard } from "./share-card";

export type OwnerExtras = {
  firstName: string | null;
  hours: { trip: number; remainingAfter: number; annual: number | null; estimated: boolean } | null;
  shareUrl: string;
  flightHref: Route;
};

/** How early to be at the terminal: half an hour, the business-aviation habit. */
const EARLY_MS = 30 * 60_000;

/**
 * A flight's confirmation as a page worth sending: the state and code, a headline, the flight
 * as a boarding card (photo, split-flap codes, the two times), when to be there, where to meet,
 * what to bring, who flies it and who to call. The owner's copy adds their hours and the link to
 * share; the shared copy is the same page without them.
 */
export async function ConfirmationDocument({
  doc,
  owner,
  phone,
  calendarHref,
}: {
  doc: ConfirmationDoc;
  owner: OwnerExtras | null;
  phone: string;
  /** The flight as an .ics file: the owner's own route, or the shared link's. */
  calendarHref: string | null;
}) {
  const t = await getTranslations("confirmation");
  const format = await getFormatter();
  const locale = await getLocale();

  const time = (d: Date, timeZone: string) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone });
  const zone = (d: Date, timeZone: string) =>
    format.dateTime(d, { timeZoneName: "short", timeZone }).split(" ").at(-1) ?? "";
  const longDay = (d: Date, timeZone: string) =>
    format.dateTime(d, { weekday: "long", day: "numeric", month: "long", timeZone });
  const shortDay = (d: Date, timeZone: string) =>
    format.dateTime(d, { weekday: "short", day: "numeric", month: "short", timeZone });

  const { from, to, fromTimeZone, toTimeZone, departsAt, minutes } = doc;
  const landsAt = doc.arrivesAt ?? (minutes ? new Date(departsAt.getTime() + minutes * 60_000) : null);
  const duration = minutes ? formatHours(minutes, locale) : null;
  const cancelled = doc.state === "cancelled";
  const ahead = doc.state === "confirmed";
  const tone = cancelled ? "plain" : doc.state === "flown" ? "ink" : "lime";
  const photo = doc.photoUrl ?? aircraftPhoto(doc.model);
  const fboQuery = [doc.fboName, doc.fboAddress].filter(Boolean).join(", ");
  const dateLabel = longDay(departsAt, fromTimeZone);

  const sub = cancelled
    ? doc.cancelReason
      ? t("cancelledBecause", { reason: doc.cancelReason })
      : t("cancelledNoReason")
    : doc.state === "flown"
      ? t("landedOn", { date: longDay(landsAt ?? departsAt, toTimeZone) })
      : doc.state === "in_air" && landsAt
        ? t("landingAt", { time: time(landsAt, toTimeZone), zone: zone(landsAt, toTimeZone) })
        : owner?.firstName
          ? t("greetingNamed", { name: owner.firstName })
          : t("greeting");

  return (
    <div className="bg-background text-text relative min-h-dvh overflow-x-clip">
      {/* A soft glow of the accent behind the headline, the only decoration on the page. */}
      <div
        aria-hidden
        className="bg-accent/10 pointer-events-none absolute top-[-220px] left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full blur-[120px]"
      />

      <header className="relative z-20 px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="bg-surface/80 border-border mx-auto flex h-14 max-w-[1180px] items-center gap-3 rounded-2xl border px-4 backdrop-blur-xl sm:px-5">
          <LogoHorizontal title="Univair Management" className="h-[17px] w-auto shrink-0" />
          <span aria-hidden className="bg-border hidden h-5 w-px sm:block" />
          <span className="text-muted hidden text-sm sm:block">{t("title")}</span>
          <div className="ml-auto flex items-center gap-1">
            <LocaleToggle />
            {owner ? (
              <Button asChild variant="ghost" size="sm" className="ml-1">
                <Link href={owner.flightHref}>
                  <ArrowLeft aria-hidden />
                  <span className="hidden sm:inline">{t("back")}</span>
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <main id="main" className="relative z-10 mx-auto max-w-[1180px] px-4 pb-16 sm:px-8">
        {/* The headline */}
        <section className="animate-rise flex flex-col items-center pt-12 text-center sm:pt-20">
          <p
            className={cn(
              "border-border bg-surface/70 inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-[13px] backdrop-blur",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full",
                cancelled ? "bg-danger" : doc.state === "flown" ? "bg-faint" : "bg-live",
                doc.state === "in_air" && "animate-pulse",
              )}
            />
            <span className="font-medium">{t(`state.${doc.state}`)}</span>
            <span aria-hidden className="text-faint">
              ·
            </span>
            <span className="text-muted tabular tracking-wide">{doc.code}</span>
          </p>
          <h1 className="mt-6 max-w-[14ch] text-[42px] leading-[1.02] font-semibold tracking-[-0.035em] text-balance sm:mt-7 sm:text-[72px] lg:text-[84px]">
            {t.rich(`headline.${doc.state}`, {
              city: to.city,
              // The destination in the accent: the one word the page is about.
              accent: (chunks) => <span className="text-accent">{chunks}</span>,
            })}
          </h1>
          <p className="text-muted mt-4 max-w-xl text-lg text-balance sm:mt-5 sm:text-xl">{sub}</p>
          {!owner && doc.ownerName ? (
            <p className="text-faint mt-3 text-sm">{t("bookedBy", { name: doc.ownerName })}</p>
          ) : null}
        </section>

        {/* The flight, as a boarding card */}
        <section
          aria-label={t("yourFlight")}
          className="animate-rise border-border bg-surface shadow-float mt-10 grid overflow-hidden rounded-[22px] border sm:mt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]"
        >
          <div className="relative aspect-[4/3] min-h-[260px] sm:aspect-[16/10] lg:aspect-auto lg:min-h-[480px]">
            <Image
              src={photo}
              alt=""
              fill
              priority
              unoptimized={typeof photo === "string"}
              sizes="(min-width: 1024px) 600px, 100vw"
              className={cn("object-cover", cancelled && "grayscale")}
            />
            <span className="theme-dark absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-5 pt-20 pb-5 sm:px-7 sm:pb-6">
              <span className="block text-[11px] font-semibold tracking-[0.14em] text-white/70 uppercase">
                {t("yourAircraft")}
              </span>
              <span className="mt-1 block text-xl font-semibold tracking-[-0.01em] text-white">{doc.registration}</span>
              <span className="block text-sm text-white/80">{doc.model}</span>
            </span>
          </div>

          <div className="flex flex-col p-5 sm:p-8 lg:p-10">
            <p className="text-accent text-[11px] font-semibold tracking-[0.14em] uppercase">{t("yourFlight")}</p>
            <p className="mt-2 text-[22px] leading-7 font-semibold tracking-[-0.015em] text-balance sm:text-[26px] sm:leading-8">
              {from.city} <span className="text-faint font-normal">→</span> {to.city}
            </p>
            <p className="text-muted mt-1 text-sm first-letter:uppercase">{dateLabel}</p>

            {/* The two codes, with the flight between them */}
            <div className="mt-7 flex items-center gap-3 sm:gap-4">
              <span className="flex shrink-0" aria-hidden>
                <span className="sm:hidden">
                  <FlapCode code={from.icao} tone={tone} size="md" muted={cancelled} />
                </span>
                <span className="hidden sm:flex">
                  <FlapCode code={from.icao} tone={tone} size="lg" muted={cancelled} />
                </span>
              </span>
              <span className="relative flex min-w-6 flex-1 items-center" aria-hidden>
                <span className="border-border w-full border-t border-dashed" />
                <span className="bg-surface text-muted absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 px-2 text-xs whitespace-nowrap">
                  <Plane className="text-accent size-3.5" strokeWidth={1.75} />
                  <span className="tabular hidden min-[420px]:inline">{duration}</span>
                </span>
              </span>
              <span className="flex shrink-0" aria-hidden>
                <span className="sm:hidden">
                  <FlapCode code={to.icao} tone={tone} size="md" muted={cancelled} align="end" />
                </span>
                <span className="hidden sm:flex">
                  <FlapCode code={to.icao} tone={tone} size="lg" muted={cancelled} align="end" />
                </span>
              </span>
            </div>
            <p className="sr-only">
              {from.name} ({from.icao}) → {to.name} ({to.icao})
            </p>

            {/* Departs / lands, like a hotel's check-in and check-out */}
            <div className="mt-7 grid grid-cols-2 gap-2.5 sm:gap-3">
              <Stop
                label={t("departs")}
                time={time(departsAt, fromTimeZone)}
                zone={zone(departsAt, fromTimeZone)}
                day={shortDay(departsAt, fromTimeZone)}
                place={from.city}
                struck={cancelled}
              />
              {landsAt ? (
                <Stop
                  label={doc.arrivesAt ? t("lands") : t("landsAbout")}
                  time={time(landsAt, toTimeZone)}
                  zone={zone(landsAt, toTimeZone)}
                  day={shortDay(landsAt, toTimeZone)}
                  place={to.city}
                  struck={cancelled}
                />
              ) : null}
            </div>

            <div className="border-border text-muted mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-5 text-sm lg:pt-6">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {doc.passengers ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="size-4" strokeWidth={1.75} aria-hidden />
                    {t("passengers", { count: doc.passengers })}
                  </span>
                ) : null}
                {doc.pilotName ? (
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="size-4" strokeWidth={1.75} aria-hidden />
                    {t("captain", { name: doc.pilotName })}
                  </span>
                ) : null}
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="text-faint text-xs">{t("code")}</span>
                <span className="text-text tabular font-semibold tracking-wide">{doc.code}</span>
              </span>
            </div>
          </div>
        </section>

        {/* When to be there */}
        {ahead ? (
          <section className="border-accent/25 bg-accent-soft mt-4 flex flex-col gap-4 rounded-[22px] border p-5 sm:mt-5 sm:flex-row sm:items-center sm:p-6">
            <span className="accent-fill flex size-11 shrink-0 items-center justify-center rounded-xl" aria-hidden>
              <Clock3 className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold tracking-[-0.01em]">
                {t("beThereBy", { time: time(new Date(departsAt.getTime() - EARLY_MS), fromTimeZone) })}
              </p>
              <p className="text-muted mt-0.5 text-sm leading-relaxed">
                {t("beThereByBody", { departs: time(departsAt, fromTimeZone), zone: zone(departsAt, fromTimeZone) })}
              </p>
            </div>
            {calendarHref ? (
              <Button asChild variant="secondary" className="shrink-0">
                <a href={calendarHref} download>
                  <CalendarPlus aria-hidden />
                  {t("addToCalendar")}
                </a>
              </Button>
            ) : null}
          </section>
        ) : null}

        {/* The owner's link, near the top where they look for it */}
        {owner && !cancelled ? (
          <div className="mt-4 sm:mt-5">
            <ShareCard url={owner.shareUrl} city={to.city} date={dateLabel} />
          </div>
        ) : null}

        {/* Where to meet */}
        <SectionTitle>{t("meet.title")}</SectionTitle>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          {doc.route ? (
            <div className="border-border bg-surface relative h-[280px] overflow-hidden rounded-[22px] border sm:h-[360px]">
              <RouteMap route={doc.route} label={t("meet.map", { from: from.city, to: to.city })} />
            </div>
          ) : null}
          <div className="flex flex-col gap-4">
            <div className="border-border bg-surface flex flex-1 flex-col rounded-[22px] border p-5 sm:p-6">
              <p className="text-faint text-[11px] font-semibold tracking-[0.14em] uppercase">{t("meet.departure")}</p>
              {doc.fboName || doc.fboAddress ? (
                <>
                  <p className="mt-2 text-[17px] leading-6 font-semibold tracking-[-0.01em]">
                    {doc.fboName ?? from.name}
                  </p>
                  {doc.fboAddress ? <p className="text-muted mt-1 text-sm leading-relaxed">{doc.fboAddress}</p> : null}
                  <p className="text-faint mt-1 text-sm">
                    {from.name} · {from.icao}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2 pt-5">
                    <Button asChild size="sm">
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fboQuery)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Navigation aria-hidden />
                        {t("meet.directions")}
                      </a>
                    </Button>
                    {doc.fboAddress ? (
                      <CopyButton value={fboQuery} label={t("meet.copyAddress")} done={t("meet.copied")} />
                    ) : null}
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-2 text-[17px] leading-6 font-semibold tracking-[-0.01em]">{from.name}</p>
                  <p className="text-muted mt-1 text-sm leading-relaxed">{t("meet.noFbo")}</p>
                </>
              )}
            </div>
            <div className="border-border bg-surface rounded-[22px] border p-5 sm:p-6">
              <p className="text-faint text-[11px] font-semibold tracking-[0.14em] uppercase">{t("meet.arrival")}</p>
              <p className="mt-2 flex items-center gap-2 text-[15px] font-semibold">
                <MapPin className="text-accent size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                {to.name}
              </p>
              <p className="text-muted mt-1 text-sm leading-relaxed">{t("meet.arrivalBody")}</p>
            </div>
          </div>
        </div>

        {/* Before you fly */}
        {!cancelled ? (
          <>
            <SectionTitle>{t("expect.title")}</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Fact
                icon={<Timer />}
                title={duration ? t("expect.time", { duration }) : t("expect.timeUnknown")}
                body={
                  landsAt
                    ? t("expect.timeBody", {
                        departs: time(departsAt, fromTimeZone),
                        fromZone: zone(departsAt, fromTimeZone),
                        lands: time(landsAt, toTimeZone),
                        toZone: zone(landsAt, toTimeZone),
                      })
                    : t("expect.timeUnknownBody", {
                        departs: time(departsAt, fromTimeZone),
                        fromZone: zone(departsAt, fromTimeZone),
                      })
                }
              />
              <Fact
                icon={<Users />}
                title={doc.passengers ? t("expect.pax", { count: doc.passengers }) : t("expect.paxUnknown")}
                body={t("expect.paxBody")}
              />
              <Fact
                icon={<IdCard />}
                title={doc.international ? t("expect.passports") : t("expect.photoId")}
                body={doc.international ? t("expect.passportsBody") : t("expect.photoIdBody")}
              />
              <Fact icon={<Luggage />} title={t("expect.bags")} body={t("expect.bagsBody")} />
              <Fact icon={<ShieldCheck />} title={t("expect.live")} body={t("expect.liveBody")} />
              <Fact icon={<RefreshCw />} title={t("expect.change")} body={t("expect.changeBody")} />
            </div>
          </>
        ) : null}

        {/* Who flies it, who to call */}
        <div className="border-border bg-surface mt-12 grid overflow-hidden rounded-[22px] border sm:mt-16 md:grid-cols-2">
          <div className="flex items-start gap-4 p-5 sm:p-7">
            {doc.pilotName ? (
              <Avatar name={doc.pilotName} image={doc.pilotImage} className="size-14 shrink-0 text-base" />
            ) : (
              <span
                className="bg-surface-muted text-muted flex size-14 shrink-0 items-center justify-center rounded-full"
                aria-hidden
              >
                <Plane className="size-5" strokeWidth={1.75} />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-faint text-[11px] font-semibold tracking-[0.14em] uppercase">{t("people.captain")}</p>
              <p className="mt-1 text-lg font-semibold tracking-[-0.01em]">{doc.pilotName ?? "—"}</p>
              <p className="text-muted mt-0.5 text-sm leading-relaxed">
                {doc.pilotName ? t("people.captainBody", { registration: doc.registration }) : t("people.captainTbd")}
              </p>
            </div>
          </div>
          <div className="border-border flex flex-col gap-4 border-t p-5 sm:p-7 md:border-t-0 md:border-l">
            <div>
              <p className="text-faint text-[11px] font-semibold tracking-[0.14em] uppercase">{t("people.dispatch")}</p>
              {phone ? (
                <p className="tabular mt-1 text-lg font-semibold tracking-[-0.01em]">{formatPhone(phone, locale)}</p>
              ) : null}
              <p className="text-muted mt-0.5 text-sm leading-relaxed">{t("people.dispatchBody")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {phone ? (
                <>
                  <Button asChild size="sm">
                    <a href={telHref(phone)}>
                      <Phone aria-hidden />
                      {t("people.call")}
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="secondary">
                    <a href={`sms:${telHref(phone).replace(/^tel:/, "")}`}>
                      <MessageSquareText aria-hidden />
                      {t("people.text")}
                    </a>
                  </Button>
                </>
              ) : null}
              {owner ? (
                <Button asChild size="sm" variant="secondary">
                  <Link href="/messages">
                    <MessageSquareText aria-hidden />
                    {t("people.write")}
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        {/* What only the owner sees */}
        {owner ? (
          <section
            aria-labelledby="owner-title"
            className="border-border mt-4 rounded-[22px] border border-dashed p-5 sm:mt-5 sm:p-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="owner-title" className="text-[15px] font-semibold tracking-[-0.01em]">
                {t("owner.title")}
              </h2>
              <p className="text-faint inline-flex items-center gap-1.5 text-xs">
                <Lock className="size-3.5" aria-hidden />
                {t("owner.private")}
              </p>
            </div>
            <dl className="mt-5 grid gap-5 sm:grid-cols-3">
              {owner.hours ? (
                <>
                  <OwnerStat label={t("owner.trip")} value={formatHours(owner.hours.trip, locale)} />
                  <OwnerStat
                    label={t("owner.left")}
                    value={`${owner.hours.estimated ? "≈ " : ""}${formatHours(owner.hours.remainingAfter, locale)}`}
                    note={
                      owner.hours.annual
                        ? t("owner.leftOf", { annual: formatHours(owner.hours.annual, locale) })
                        : undefined
                    }
                    bar={
                      owner.hours.annual
                        ? Math.max(0, Math.min(1, owner.hours.remainingAfter / owner.hours.annual))
                        : undefined
                    }
                  />
                </>
              ) : null}
              {doc.ownerName ? <OwnerStat label={t("owner.bookedUnder")} value={doc.ownerName} small /> : null}
            </dl>
            {owner.hours?.estimated ? <p className="text-faint mt-4 text-xs">{t("owner.estimated")}</p> : null}
          </section>
        ) : null}

        <footer className="text-faint mt-14 flex flex-col items-center gap-2 text-center text-xs sm:mt-20">
          <Star title="Univair" className="text-muted h-4 w-auto" />
          <p>{t("footer", { code: doc.code })}</p>
          {phone ? <p>{t("questions", { phone: formatPhone(phone, locale) })}</p> : null}
        </footer>
      </main>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="mt-14 mb-5 text-center text-[26px] font-semibold tracking-[-0.025em] sm:mt-20 sm:mb-7 sm:text-[34px]">
      {children}
    </h2>
  );
}

/** One end of the flight: a dark band with the label, then the time large, the day and the place. */
function Stop({
  label,
  time,
  zone,
  day,
  place,
  struck,
}: {
  label: string;
  time: string;
  zone: string;
  day: string;
  place: string;
  struck: boolean;
}) {
  return (
    <div className="border-border bg-surface-muted overflow-hidden rounded-2xl border">
      <p className="bg-primary text-primary-foreground py-1.5 text-center text-[11px] font-semibold tracking-[0.12em] uppercase">
        {label}
      </p>
      <div className="flex flex-col items-center px-2 py-4 text-center sm:py-5">
        <p
          className={cn(
            "tabular text-[30px] leading-none font-semibold tracking-[-0.03em] sm:text-[40px]",
            struck && "text-muted line-through",
          )}
        >
          {time}
        </p>
        <p className="text-muted mt-2 text-xs first-letter:uppercase sm:text-[13px]">
          {day} · {zone}
        </p>
        <p className="text-faint mt-0.5 truncate text-xs">{place}</p>
      </div>
    </div>
  );
}

function Fact({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="border-border bg-surface flex gap-3.5 rounded-2xl border p-4 sm:p-5">
      <span
        className="bg-accent-soft text-accent flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-[18px] [&_svg]:stroke-[1.75]"
        aria-hidden
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-semibold tracking-[-0.01em]">{title}</p>
        <p className="text-muted mt-1 text-sm leading-relaxed">{body}</p>
      </div>
    </div>
  );
}

function OwnerStat({
  label,
  value,
  note,
  bar,
  small,
}: {
  label: string;
  value: string;
  note?: string;
  bar?: number;
  small?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-muted text-sm">{label}</dt>
      <dd className={cn("tabular mt-1 font-semibold tracking-[-0.02em]", small ? "text-lg" : "text-[28px] leading-8")}>
        {value}
      </dd>
      {bar !== undefined ? (
        <div className="bg-surface-muted mt-3 h-1.5 overflow-hidden rounded-full" aria-hidden>
          <div className="accent-fill h-full rounded-full" style={{ width: `${Math.round(bar * 100)}%` }} />
        </div>
      ) : null}
      {note ? <dd className="text-faint mt-1.5 text-xs">{note}</dd> : null}
    </div>
  );
}
