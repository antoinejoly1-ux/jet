import {
  CalendarDays,
  ChartNoAxesColumn,
  ChevronRight,
  Clock3,
  MessageCircle,
  Plane,
  PlaneTakeoff,
  ReceiptText,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { Metadata, Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { TeamFaces } from "@/components/brand/team";
import { ContactButtons } from "@/components/common/contact-buttons";
import { DateLeaf } from "@/components/flights/date-leaf";
import { RouteLabel } from "@/components/flights/route-label";
import { RequestFlightButton } from "@/components/flights/request-flight";
import { DAY_DOT, DAY_FILL } from "@/components/operations/day-status";
import { LiveAircraft } from "@/components/tracking/live-aircraft";
import { AnimatedIcon, type AnimatedIconName } from "@/components/animated-icons/AnimatedIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { LiveDot } from "@/components/ui/live-dot";
import { Money } from "@/components/ui/money";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { daysFrom, dayStart } from "@/lib/availability-days";
import type { Viewer } from "@/lib/auth/session";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatHours } from "@/lib/format";
import { insightsFor, type Insight } from "@/lib/insights";
import { getAvailability } from "@/lib/services/availability";
import { getOwnerActivity, getOwnerHome, type ActivityItem, type ShareSummary } from "@/lib/services/dashboard";
import { listOpenFlightRequests } from "@/lib/services/flight-requests";
import { listOwnerFlights } from "@/lib/services/flights";
import { getAircraftLive, type AircraftLive } from "@/lib/services/tracking";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { notificationValues } from "@/lib/notification-types";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("home") };
}

/** Morning, afternoon or evening in Montreal, where Univair and its owners are. */
function partOfDay(now: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("en-CA", { hour: "numeric", hour12: false, timeZone: OPERATOR_TIME_ZONE }).format(now),
  );
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

/** "Pilatus PC-12 NGX" → "PC-12": how owners talk about their aircraft. */
const shortModel = (model: string) =>
  model
    .replace(/^(Pilatus|Beechcraft|Bombardier|Cessna|Embraer|Textron)\s+/i, "")
    .replace(/\s+(NGX|NG|i|E)$/i, "")
    .trim();

/** A link in a card's top right corner, Mercury's « View › ». */
function CardLink({ href, children }: { href: Route; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-accent inline-flex items-center gap-0.5 text-[13px] font-medium whitespace-nowrap hover:underline"
    >
      {children}
      <ChevronRight className="size-3.5" aria-hidden />
    </Link>
  );
}

export default async function HomePage() {
  const viewer = await requireAccess();
  const t = await getTranslations("home");
  const tr = await getTranslations("requestFlight");
  const format = await getFormatter();
  const [summaries, activity, flights, requests] = await Promise.all([
    getOwnerHome(db, viewer),
    getOwnerActivity(db, viewer),
    listOwnerFlights(db, viewer),
    listOpenFlightRequests(db, viewer),
  ]);
  const now = new Date();
  const firstName = viewer.viewingAs ? viewer.viewingAs.ownerName : (viewer.name.split(" ")[0] ?? "");
  const today = format.dateTime(now, { weekday: "long", day: "numeric", month: "long", timeZone: OPERATOR_TIME_ZONE });

  // Mercury's « Welcome, Sam »: the greeting at title size, the date under it.
  const greeting = (
    <div className="animate-rise">
      <p className="text-[26px] leading-8 font-normal tracking-[-0.015em] sm:text-[28px] sm:leading-9">
        {t(`greetings.${partOfDay(now)}`, { name: firstName })}
      </p>
      <p className="text-muted mt-1 text-sm first-letter:uppercase">{today}</p>
    </div>
  );

  if (summaries.length === 0) return <NoShareHome viewer={viewer} greeting={greeting} />;

  const day0 = zonedDay(new Date());
  const from = dayStart(day0);
  const shares = await Promise.all(
    summaries.map(async (s) => {
      const [{ periods }, live] = await Promise.all([
        getAvailability(db, viewer, s.aircraft.id, from, new Date(from.getTime() + (AHEAD + 1) * 86_400_000), {
          ownerView: true,
        }),
        getAircraftLive(db, viewer, s.aircraft.id, { ownerView: true }),
      ]);
      return { summary: s, live, ahead: daysFrom(day0, AHEAD, periods) };
    }),
  );
  const first = shares[0]!;
  const money = shares.filter((x) => x.summary.showFinances);

  return (
    <div className="flex flex-col gap-6 pb-8 sm:gap-8">
      <div className="flex flex-col gap-5">
        {greeting}
        {/* The page's actions, as Mercury's Send · Transfer · Deposit row. */}
        <div className="flex flex-wrap items-center gap-2">
          <RequestFlightButton>
            <PlaneTakeoff aria-hidden />
            {tr("open")}
          </RequestFlightButton>
          <Button asChild variant="secondary">
            <a href="#live">
              <LiveDot tone={first.live.state === "in_flight" ? "live" : "muted"} className="size-2" />
              {first.live.state === "in_flight" ? t("hero.follow") : t("hero.seeOnMap")}
            </a>
          </Button>
          <Button asChild variant="secondary" className="hidden sm:inline-flex">
            <Link href={`/availability?aircraft=${first.summary.aircraft.id}`}>
              <CalendarDays aria-hidden />
              {t("seeCalendar")}
            </Link>
          </Button>
        </div>
      </div>

      {shares.map((x, i) => (
        <ShareSection
          key={x.summary.shareId}
          summary={x.summary}
          live={x.live}
          freeDays={x.ahead.filter((d) => d.status === "free").length}
          first={i === 0}
          showOwner={summaries.length > 1}
        />
      ))}

      {/* Mercury's widgets: two columns of cards, the wide one on the left. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <UpcomingFlights flights={flights.upcoming.slice(0, 4)} requests={requests} />
        {money.length ? (
          <>
            {money.map((x) => (
              <InvoiceCard key={x.summary.shareId} summary={x.summary} />
            ))}
            {shares.map((x) => (
              <FortnightCard key={x.summary.shareId} summary={x.summary} ahead={x.ahead} today={day0} />
            ))}
            <TeamCard />
          </>
        ) : (
          <>
            <TeamCard />
            {shares.map((x) => (
              <FortnightCard
                key={x.summary.shareId}
                summary={x.summary}
                ahead={x.ahead}
                today={day0}
                className="lg:col-span-2"
              />
            ))}
          </>
        )}
      </div>

      <ActivityFeed items={activity} />
    </div>
  );
}

const AHEAD = 14;

async function ShareSection({
  summary: s,
  live,
  freeDays,
  first,
  showOwner,
}: {
  summary: ShareSummary;
  live: AircraftLive;
  freeDays: number;
  first: boolean;
  showOwner: boolean;
}) {
  const t = await getTranslations("home");
  const format = await getFormatter();
  const locale = await getLocale();
  const year = new Date().getFullYear();
  const remaining = s.annualMinutes ? Math.min(1, Math.max(0, s.minutesRemaining / s.annualMinutes)) : null;
  const shortDay = (d: Date) => format.dateTime(d, { day: "numeric", month: "short" });

  const insights = insightsFor({
    now: new Date(),
    minutesRemaining: s.minutesRemaining,
    usedThisYearMinutes: s.usedThisYearMinutes,
    budget: s.budget,
  });

  return (
    <section aria-labelledby={`share-${s.shareId}`} className="flex flex-col gap-6 sm:gap-8">
      <StatusCard summary={s} live={live} heading={first ? "h1" : "h2"} showOwner={showOwner} />

      <InstrumentStrip>
        <Instrument
          label={t("hoursRemaining")}
          value={formatHours(s.minutesRemaining, locale)}
          caption={s.annualMinutes ? t("ofAnnual", { hours: formatHours(s.annualMinutes, locale) }) : undefined}
          meter={remaining}
        />
        <Instrument
          label={t("flownThisYear", { year })}
          value={formatHours(s.usedThisYearMinutes, locale)}
          caption={t("flownCaption")}
        />
        {s.showFinances ? (
          <Instrument
            label={t("spentThisYear", { year })}
            value={s.budget ? <Money cents={s.budget.spentCents} currency={s.budget.currency} locale={locale} /> : "—"}
            caption={
              s.budget
                ? t("ofPlannedShort", {
                    amount: format.number(s.budget.plannedCents / 100, {
                      style: "currency",
                      currency: s.budget.currency,
                      currencyDisplay: "narrowSymbol",
                      maximumFractionDigits: 0,
                    }),
                  })
                : t("budgetEmpty")
            }
            meter={s.budget && s.budget.plannedCents > 0 ? s.budget.spentCents / s.budget.plannedCents : null}
          />
        ) : (
          <Instrument
            label={t("availability")}
            value={t("freeDaysShort", { count: freeDays })}
            caption={t("freeDaysLabel", { days: AHEAD })}
          />
        )}
        <Instrument
          label={t("nextMaintenance")}
          value={s.nextMaintenance ? shortDay(s.nextMaintenance.startsAt) : "—"}
          caption={
            s.nextMaintenance
              ? s.nextMaintenance.endsAt
                ? t("maintenanceEnds", { date: shortDay(s.nextMaintenance.endsAt) })
                : undefined
              : t("nextMaintenanceEmpty")
          }
        />
      </InstrumentStrip>

      {insights.length ? <InsightLine items={insights} /> : null}

      <LiveAircraft initial={live} />
    </section>
  );
}

/** The next two weeks at a glance: one soft bar per day. */
async function FortnightCard({
  summary: s,
  ahead,
  today: day0,
  className,
}: {
  summary: ShareSummary;
  ahead: ReturnType<typeof daysFrom>;
  today: string;
  className?: string;
}) {
  const t = await getTranslations("home");
  const format = await getFormatter();
  const freeDays = ahead.filter((d) => d.status === "free").length;
  const partly = ahead.filter((d) => d.partial).length;
  return (
    <Card className={className}>
      <CardHeader
        title={t("availability")}
        description={t("freeDays", { count: freeDays, partly, days: AHEAD })}
        actions={<CardLink href={`/availability?aircraft=${s.aircraft.id}` as Route}>{t("seeCalendar")}</CardLink>}
      />
      <ol className="grid grid-cols-14 gap-1 sm:gap-1.5" aria-hidden>
        {ahead.map((d) => {
          const date = new Date(`${d.day}T12:00:00`);
          const isToday = d.day === day0;
          return (
            <li key={d.day} className="flex min-w-0 flex-col items-center gap-1.5">
              <span className="text-muted text-[11px] leading-4">{format.dateTime(date, { weekday: "narrow" })}</span>
              {d.partial ? (
                // Partly booked: free (green) with the booked part as a band along the bottom.
                <span className={cn("relative h-9 w-full overflow-hidden rounded-md sm:h-10", DAY_FILL.free)}>
                  <span className={cn("absolute inset-x-0 bottom-0 h-2/5", DAY_FILL[d.status])} />
                </span>
              ) : (
                <span className={cn("h-9 w-full rounded-md sm:h-10", DAY_FILL[d.status])} title={d.day} />
              )}
              <span
                className={cn(
                  "tabular flex size-6 items-center justify-center rounded-full text-xs",
                  isToday ? "bg-text text-background font-medium" : "text-muted",
                )}
              >
                {format.dateTime(date, { day: "numeric" })}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="text-muted mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs">
        <Legend className={DAY_DOT.free} label={t("legendFree")} />
        {partly ? (
          <span className="inline-flex items-center gap-2">
            <span className={cn("relative h-2 w-3.5 overflow-hidden rounded-full", DAY_DOT.free)} aria-hidden>
              <span className={cn("absolute inset-y-0 right-0 w-1/2", DAY_DOT.booked)} />
            </span>
            {t("legendPartly")}
          </span>
        ) : null}
        <Legend className={DAY_DOT.mine} label={t("legendMine")} />
        <Legend className={DAY_DOT.booked} label={t("legendBooked")} />
        <Legend className={DAY_DOT.maintenance} label={t("legendMaintenance")} />
      </div>
    </Card>
  );
}

/** The latest invoice, its total first. */
async function InvoiceCard({ summary: s }: { summary: ShareSummary }) {
  const t = await getTranslations("home");
  const format = await getFormatter();
  const locale = await getLocale();
  return (
    <Card className="flex flex-col">
      <CardHeader title={t("latestInvoice")} actions={<CardLink href="/invoices">{t("seeInvoices")}</CardLink>} />
      {s.latestInvoice ? (
        <>
          <p className="text-[28px] leading-9 font-normal tracking-[-0.01em]">
            <Money cents={s.latestInvoice.totalCents} currency={s.latestInvoice.currency} locale={locale} />
          </p>
          <p className="text-muted mt-1 text-[13px]">
            <span className="tabular">{s.latestInvoice.number}</span> ·{" "}
            {format.dateTime(new Date(`${s.latestInvoice.issuedOn}T12:00:00`), { dateStyle: "long" })}
          </p>
          <div className="mt-auto pt-6">
            <Button asChild variant="outline" size="sm">
              <Link href={`/invoices/${s.latestInvoice.id}`}>
                <ReceiptText aria-hidden />
                {t("seeInvoice")}
              </Link>
            </Button>
          </div>
        </>
      ) : (
        <p className="text-muted text-sm">{t("latestInvoiceEmpty")}</p>
      )}
    </Card>
  );
}

/**
 * The aircraft right now, in one calm card: a small photo, its state, where
 * it's going and how far along. Its headline is the page's h1.
 */
async function StatusCard({
  summary: s,
  live,
  heading,
  showOwner,
}: {
  summary: ShareSummary;
  live: AircraftLive;
  heading: "h1" | "h2";
  showOwner: boolean;
}) {
  const t = await getTranslations("home");
  const tl = await getTranslations("live");
  const format = await getFormatter();
  const model = shortModel(s.aircraft.model);
  // With the zone (« 22 h 13 HAE »): owners travel, and an arrival time means nothing without it.
  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  const flying = live.state === "in_flight";

  const [headline, subline] = flying
    ? [
        t("hero.flying", { model }),
        live.leg
          ? t("hero.flyingTo", {
              city: live.leg.to.city || live.leg.to.icao,
              time: live.leg.eta ? time(live.leg.eta) : "—",
            })
          : live.flightOf === "co_owner" && live.coOwnerName
            ? tl("coOwnerFlight", { name: live.coOwnerName })
            : null,
      ]
    : live.state === "maintenance"
      ? [
          t("hero.maintenance", { model }),
          s.nextMaintenance?.endsAt
            ? t("hero.maintenanceUntil", {
                date: format.dateTime(s.nextMaintenance.endsAt, { day: "numeric", month: "long" }),
              })
            : null,
        ]
      : [
          t("hero.waiting", { model }),
          live.nextFlight
            ? t("hero.nextDeparture", {
                date: format.dateTime(new Date(live.nextFlight.departsAt), {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                }),
                route: `${live.nextFlight.fromCode} → ${live.nextFlight.toCode}`,
              })
            : live.place
              ? t("hero.waitingAt", { city: live.place.city || live.place.icao })
              : null,
        ];
  const Heading = heading;
  const progress = live.leg ? Math.round(live.leg.progress * 100) : 0;

  return (
    <Card className="animate-rise p-0 sm:p-0">
      <div className="flex items-start gap-4 p-5 sm:gap-5 sm:p-6">
        <span className="bg-surface-muted border-border relative size-12 shrink-0 overflow-hidden rounded-xl border sm:size-16">
          <Image
            src={live.photoUrl ?? aircraftPhoto(s.aircraft.model)}
            unoptimized={Boolean(live.photoUrl)}
            alt=""
            fill
            sizes="64px"
            className="object-cover"
          />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className="text-muted flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] leading-5">
              <span id={`share-${s.shareId}`} className="text-text font-medium">
                {s.aircraft.registration}
              </span>
              <span aria-hidden className="hidden sm:inline">
                ·
              </span>
              <span>{s.aircraft.model}</span>
              <span aria-hidden className="hidden sm:inline">
                ·
              </span>
              <span className="hidden sm:inline">
                {t("shareOf", { percent: format.number(s.percentageBp / 10000, { style: "percent" }) })}
                {showOwner ? ` · ${s.ownerName}` : ""}
              </span>
            </p>
            {flying ? (
              <Badge tone="success" className="shrink-0 gap-1.5">
                <LiveDot className="size-2" />
                {tl("states.in_flight")}
              </Badge>
            ) : live.state === "maintenance" ? (
              <Badge tone="warning" className="shrink-0">
                {tl("states.maintenance")}
              </Badge>
            ) : (
              <Badge tone="neutral" className="shrink-0">
                {tl(`states.${live.state}`)}
              </Badge>
            )}
          </div>
          <Heading className="mt-2 text-[22px] leading-7 font-normal tracking-[-0.015em] text-balance sm:mt-1.5 sm:text-2xl sm:leading-8">
            {headline}
          </Heading>
          {subline ? <p className="text-muted mt-1 text-sm first-letter:uppercase">{subline}</p> : null}
        </div>
      </div>

      {flying && live.leg ? (
        <div className="border-border bg-sidebar rounded-b-xl border-t px-5 py-4 sm:px-6">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 sm:gap-6">
            <p className="text-[15px] font-medium">{live.leg.from.icao}</p>
            <div className="relative h-px" aria-hidden>
              <div className="bg-border absolute inset-0" />
              <div className="bg-accent absolute inset-y-0 left-0" style={{ width: `${progress}%` }} />
              <span
                className="bg-surface border-accent absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                style={{ left: `${progress}%` }}
              />
            </div>
            <p className="text-[15px] font-medium">{live.leg.to.icao}</p>
          </div>
          <div className="text-muted mt-1 flex justify-between gap-6 text-xs leading-5">
            <p className="min-w-0">
              <span className="block sm:inline">{live.leg.from.city || live.leg.from.name}</span>
              {live.leg.departsAt ? (
                <span className="tabular block sm:inline">
                  <span className="hidden sm:inline"> · </span>
                  {time(live.leg.departsAt)}
                </span>
              ) : null}
            </p>
            <p className="min-w-0 text-right">
              <span className="block sm:inline">{live.leg.to.city || live.leg.to.name}</span>
              {live.leg.eta ? (
                <span className="tabular block sm:inline">
                  <span className="hidden sm:inline"> · </span>
                  {time(live.leg.eta)}
                </span>
              ) : null}
            </p>
          </div>
          <p className="sr-only">{tl("progress", { percent: progress })}</p>
        </div>
      ) : null}
    </Card>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cn("h-2 w-3.5 rounded-full", className)} aria-hidden />
      {label}
    </span>
  );
}

/** Upcoming flights as itinerary rows, the confirmed ones and the requests still being planned. */
async function UpcomingFlights({
  flights,
  requests,
}: {
  flights: Awaited<ReturnType<typeof listOwnerFlights>>["upcoming"];
  requests: Awaited<ReturnType<typeof listOpenFlightRequests>>;
}) {
  const t = await getTranslations("home");
  const tr = await getTranslations("requestFlight");
  const format = await getFormatter();
  const now = new Date();
  const month = (d: Date) => format.dateTime(d, { month: "short" }).replace(".", "");
  return (
    <Card className="flex flex-col">
      <CardHeader title={t("upcomingTitle")} actions={<CardLink href="/flights">{t("allFlights")}</CardLink>} />
      {flights.length === 0 && requests.length === 0 ? (
        <div className="flex flex-1 flex-col items-start justify-center gap-4 py-4">
          <p className="text-muted text-sm">{t("nextFlightEmpty")}</p>
        </div>
      ) : (
        <ul className="divide-border -mx-2 -mb-2 divide-y">
          {/* Asked for, not yet confirmed: shown first so the owner knows it was heard. */}
          {requests.map((r) => {
            const d = new Date(`${r.date}T12:00:00`);
            return (
              <li key={r.id} className="flex items-center gap-4 px-2 py-3">
                <DateLeaf month={month(d)} day={format.dateTime(d, { day: "numeric" })} pending />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    <RouteLabel from={r.from} to={r.to} />
                  </p>
                  <p className="text-muted mt-0.5 text-[13px]">
                    {tr("pendingHint")} · <span className="whitespace-nowrap">{r.registration}</span>
                  </p>
                </div>
                <Badge tone="warning" className="hidden sm:inline-flex">
                  {tr("pending")}
                </Badge>
              </li>
            );
          })}
          {flights.map((f) => {
            const flying = f.status === "scheduled" && f.departsAt <= now;
            return (
              <li key={f.id}>
                <Link
                  href={`/flights/${f.id}`}
                  className="hover:bg-surface-sunken flex items-center gap-4 rounded-lg px-2 py-3 transition-colors"
                >
                  <DateLeaf month={month(f.departsAt)} day={format.dateTime(f.departsAt, { day: "numeric" })} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      <RouteLabel from={f.fromAirport} to={f.toAirport} />
                    </p>
                    <p className="text-muted mt-0.5 text-[13px] first-letter:uppercase">
                      {format.dateTime(f.departsAt, {
                        weekday: "long",
                        hour: "numeric",
                        minute: "2-digit",
                        timeZoneName: "short",
                      })}
                      {" · "}
                      <span className="whitespace-nowrap">{f.registration}</span>
                    </p>
                  </div>
                  {flying ? (
                    <Badge tone="success" className="gap-1.5">
                      <LiveDot className="size-2" /> {t("inTheAir")}
                    </Badge>
                  ) : (
                    <ChevronRight className="text-faint size-4 shrink-0" aria-hidden />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** The people behind the aircraft: their faces, one line, and how to reach them. */
async function TeamCard() {
  const t = await getTranslations("home");
  const tt = await getTranslations("teamReach");
  return (
    <Card className="flex flex-col">
      <CardHeader title={t("teamEyebrow")} />
      <TeamFaces size={40} />
      <p className="mt-4 text-[15px] font-medium">{tt("title")}</p>
      <p className="text-muted mt-1 text-sm leading-relaxed">{tt("body")}</p>
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        {env.OPERATOR_PHONE ? (
          <ContactButtons />
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href="/messages">
              <MessageCircle aria-hidden />
              {t("writeTeam")}
            </Link>
          </Button>
        )}
      </div>
    </Card>
  );
}

const NOTICE_ICON: Record<string, AnimatedIconName> = {
  "invoice.issued": "invoice",
  "budget.published": "wallet",
  "hours.low": "clock",
  "maintenance.planned": "wrench",
  "message.from_dispatch": "chat",
  "flight.confirmed": "planeTakeoff",
  "flight.scheduled": "planeTakeoff",
  "flight.changed": "calendar",
  "flight.cancelled": "calendar",
};

/** "Activité": what happened lately, as quiet rows in a card (Mercury's recent transactions). */
async function ActivityFeed({ items }: { items: ActivityItem[] }) {
  const t = await getTranslations("home");
  const tn = await getTranslations("notifications");
  const format = await getFormatter();
  const locale = await getLocale();
  return (
    <Card aria-labelledby="activity">
      <CardHeader
        id="activity"
        title={t("activityTitle")}
        actions={<CardLink href="/flights">{t("activityAll")}</CardLink>}
      />
      {items.length === 0 ? (
        <p className="text-muted text-sm">{t("activityEmpty")}</p>
      ) : (
        <ul className="divide-border -mx-2 -mb-2 divide-y">
          {items.map((item) => {
            const glyph: AnimatedIconName = item.kind === "flight" ? "plane" : (NOTICE_ICON[item.type] ?? "bell");
            const body =
              item.kind === "flight" ? (
                <>
                  <span className="block">
                    {t("flightCompleted")} · <RouteLabel from={item.from} to={item.to} codes={false} />
                  </span>
                  <span className="text-muted block text-[13px]">
                    {item.registration}
                    {item.minutes
                      ? ` · ${t("flightLength", { hours: Math.floor(item.minutes / 60), minutes: String(item.minutes % 60).padStart(2, "0") })}`
                      : ""}
                  </span>
                </>
              ) : (
                <span className={cn("line-clamp-2", item.unread ? "text-text font-medium" : "text-text")}>
                  {tn(`types.${item.type}`, notificationValues(item.data, locale))}
                </span>
              );
            return (
              <li key={`${item.kind}-${item.id}`}>
                <Link
                  href={(item.kind === "notice" ? item.href : `/flights/${item.id}`) as Route}
                  className={cn(
                    "hover:bg-surface-sunken flex items-center gap-3.5 rounded-lg px-2 py-3 transition-colors",
                    item.kind === "notice" && "ai-trigger",
                  )}
                >
                  <span className="bg-surface-muted text-muted relative flex size-9 shrink-0 items-center justify-center rounded-full">
                    <AnimatedIcon name={glyph} size={16} />
                    {item.kind === "notice" && item.unread ? (
                      <span
                        className="bg-accent ring-surface absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2"
                        aria-hidden
                      />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 text-sm leading-snug">
                    {body}
                    <span className="text-muted block text-[13px] sm:hidden">{format.relativeTime(item.at)}</span>
                  </span>
                  <time dateTime={item.at.toISOString()} className="text-muted hidden shrink-0 text-[13px] sm:block">
                    {format.relativeTime(item.at)}
                  </time>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** A line or two of perspective under the figures, each in a quiet card. */
async function InsightLine({ items }: { items: Insight[] }) {
  const t = await getTranslations("home.insights");
  const format = await getFormatter();
  const pct = (n: number) => format.number(n, { style: "percent", maximumFractionDigits: 0 });
  const month = (ym: string) =>
    format.dateTime(new Date(`${ym}-15T12:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  const text = (i: Insight) =>
    i.kind === "hoursPace"
      ? t("hoursPace", { months: format.number(i.months, { maximumFractionDigits: 1 }), until: month(i.until) })
      : i.kind === "hoursUnused"
        ? t("hoursUnused")
        : t(i.tone === "warning" ? "budgetAhead" : "budgetOnTrack", {
            spent: pct(i.spentShare),
            year: pct(i.yearShare),
          });
  return (
    <ul aria-label={t("label")} className={cn("-mt-2 grid gap-3 sm:-mt-4", items.length > 1 && "md:grid-cols-2")}>
      {items.map((i) => {
        const money = i.kind === "budgetPace";
        const Glyph = money ? Wallet : Clock3;
        const warn = i.tone === "warning";
        return (
          <li
            key={i.kind}
            className="bg-surface border-border shadow-card flex items-start gap-3 rounded-xl border px-4 py-3.5 text-sm leading-relaxed"
          >
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full",
                warn ? "bg-warning/12 text-warning" : "bg-surface-muted text-muted",
              )}
            >
              <Glyph strokeWidth={1.75} aria-hidden className="size-3.5" />
            </span>
            <span className="text-muted flex-1 pt-0.5">
              {text(i)}
              {money ? (
                <>
                  {" "}
                  <Link href="/finances" className="text-accent font-medium whitespace-nowrap hover:underline">
                    {t("details")}
                  </Link>
                </>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Home for someone with no share of their own: a holding company's
 * bookkeeper gets their two tools up front; staff, the way back to Admin;
 * anyone else, a calm word on what will appear.
 */
async function NoShareHome({ viewer, greeting }: { viewer: Viewer; greeting: ReactNode }) {
  const t = await getTranslations("home");
  const companies = viewer.managedCompanyIds ?? [];
  const books = !viewer.staffRole && companies.length > 0;

  const tiles: { href: Route; icon: typeof Plane; title: string; body: string }[] = books
    ? [
        { href: "/billing", icon: ReceiptText, title: t("books.billing"), body: t("books.billingBody") },
        {
          href: `/results/${companies[0]}` as Route,
          icon: ChartNoAxesColumn,
          title: t("books.results"),
          body: t("books.resultsBody"),
        },
      ]
    : viewer.staffRole
      ? [{ href: "/admin", icon: ShieldCheck, title: t("staff.admin"), body: t("staff.adminBody") }]
      : [];

  return (
    <div className="flex flex-col gap-6 pb-8 sm:gap-8">
      {greeting}
      <Card className="animate-rise p-0 sm:p-0">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
          <span className="bg-accent-soft text-accent flex size-14 shrink-0 items-center justify-center rounded-xl sm:size-16">
            {books ? (
              <ReceiptText className="size-6" strokeWidth={1.5} aria-hidden />
            ) : (
              <Plane className="size-6" strokeWidth={1.5} aria-hidden />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] leading-7 font-normal tracking-[-0.015em] text-balance sm:text-2xl sm:leading-8">
              {books ? t("books.title") : viewer.staffRole ? t("staff.title") : t("noShareTitle")}
            </h1>
            <p className="text-muted mt-1 max-w-2xl text-sm leading-relaxed">
              {books ? t("books.body") : viewer.staffRole ? t("noShareStaffBody") : t("noShareBody")}
            </p>
          </div>
        </div>
      </Card>

      {tiles.length ? (
        <ul className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2">
          {tiles.map(({ href, icon: Glyph, title, body }) => (
            <li key={href}>
              <Link
                href={href}
                className="group bg-surface border-border shadow-card hover:border-faint flex h-full items-start gap-4 rounded-xl border p-5 transition-colors sm:p-6"
              >
                <span className="bg-surface-muted text-text flex size-10 shrink-0 items-center justify-center rounded-full">
                  <Glyph className="size-[18px]" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{title}</span>
                  <span className="text-muted mt-1 block text-sm leading-relaxed">{body}</span>
                </span>
                <ChevronRight
                  className="text-faint group-hover:text-text mt-0.5 size-4 shrink-0 transition-colors"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
