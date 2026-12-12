import { ChevronRight, Clock, Inbox, PlaneTakeoff, Plus, Users } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AircraftFilter, ScrollIntoView } from "@/components/admin/flight-filters";
import { FlightRowActions } from "@/components/admin/flight-row-actions";
import { RequestQueueActions } from "@/components/admin/request-queue-actions";
import { RouteCodes } from "@/components/flights/route-codes";
import { FilterPills, Toolbar } from "@/components/admin/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DownloadLink } from "@/components/ui/download-link";
import { PageHeader } from "@/components/ui/page-header";
import { dayStart } from "@/lib/availability-days";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours } from "@/lib/format";
import { airport } from "@/lib/airports";
import { listAircraft } from "@/lib/services/aircraft";
import { listPendingFlightRequests } from "@/lib/services/flight-requests";
import { listFlights } from "@/lib/services/flights";
import { type FlightDisplayStatus, FLIGHT_STATUS_TONE, flightDisplayStatus } from "@/lib/flight-status";
import { zonedDay, zonedLocalToUtc } from "@/lib/time";
import { cn } from "@/lib/utils";
import { cancelFlightAction, completeFlightAction, declineFlightRequestAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("flights") };
}

const DAY_MS = 86_400_000;
const PAST_PAGE = 50;

export default async function AdminFlightsPage({ searchParams }: PageProps<"/admin/flights">) {
  const viewer = await requireStaff();
  const t = await getTranslations("flights");
  const format = await getFormatter();
  const locale = await getLocale();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const view = str("view") === "past" ? "past" : "upcoming";
  const aircraftId = str("aircraft");
  const before = str("before") ? new Date(str("before")) : null;
  const justSaved = str("new");

  // Upcoming: from the start of today (local) for 30 days. Past: everything flown, newest first, a page at a time.
  const now = new Date();
  const today = dayStart(zonedDay(now));
  const cursor = before && !Number.isNaN(before.getTime()) && before < now ? before : now;
  const canWrite = can(viewer, "operations:write");
  const [fetched, fleet, recent, requests] = await Promise.all([
    view === "upcoming"
      ? listFlights(db, viewer, {
          from: today,
          to: new Date(today.getTime() + 31 * DAY_MS),
          aircraftId: aircraftId || undefined,
        })
      : listFlights(db, viewer, {
          to: cursor,
          aircraftId: aircraftId || undefined,
          latestFirst: true,
          limit: PAST_PAGE + 1,
        }),
    listAircraft(db, viewer),
    // Flights that have landed but are still "Prévu": their hours aren't counted until someone closes them.
    view === "upcoming"
      ? listFlights(db, viewer, {
          from: new Date(now.getTime() - 60 * DAY_MS),
          to: now,
          aircraftId: aircraftId || undefined,
          status: "scheduled",
        })
      : Promise.resolve([]),
    view === "upcoming" && canWrite ? listPendingFlightRequests(db, viewer) : Promise.resolve([]),
  ]);
  const shown = (f: (typeof fetched)[number]) => flightDisplayStatus(f, now);
  const toClose = recent.filter((f) => shown(f) === "to_close");
  const planned = (f: { departsAt: Date; arrivesAt: Date | null }) =>
    f.arrivesAt ? Math.round((f.arrivesAt.getTime() - f.departsAt.getTime()) / 60_000) : null;
  const hasMore = view === "past" && fetched.length > PAST_PAGE;
  const page = hasMore ? fetched.slice(0, PAST_PAGE) : fetched;
  // A flight in the air is still "À venir" until it lands; "Passés" is what's behind us.
  // Cancelled flights leave "À venir" and wait, muted, at the bottom.
  const rows =
    view === "upcoming" ? page.filter((f) => f.status !== "cancelled") : page.filter((f) => shown(f) !== "in_flight");
  const cancelled = view === "upcoming" ? page.filter((f) => f.status === "cancelled") : [];

  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = zonedDay(r.departsAt);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const todayKey = zonedDay(now);
  const dayLabel = (key: string) => {
    const label = format.dateTime(new Date(`${key}T12:00:00Z`), {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
    return key === todayKey ? `${t("today")} · ${label}` : label;
  };
  const time = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit" });
  const href = (params: Record<string, string>) =>
    `/admin/flights?${new URLSearchParams({ ...params, ...(aircraftId ? { aircraft: aircraftId } : {}) })}`;
  const tab = (v: "upcoming" | "past") => href({ view: v });

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            <DownloadLink
              href={`/admin/flights/export?${new URLSearchParams({ view, ...(aircraftId ? { aircraft: aircraftId } : {}) })}`}
            >
              {t("exportCsv")}
            </DownloadLink>
            {canWrite ? (
              <Button asChild size="sm">
                <Link href="/admin/flights/new">
                  <Plus aria-hidden />
                  {t("new")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <Toolbar>
        <FilterPills
          label={t("view")}
          items={(["upcoming", "past"] as const).map((v) => ({
            key: v,
            href: tab(v),
            label: t(`views.${v}`),
            current: view === v,
          }))}
        />
        <AircraftFilter
          value={aircraftId}
          label={t("aircraft")}
          allLabel={t("allAircraft")}
          fleet={fleet.map(({ id, registration }) => ({ id, registration }))}
        />
      </Toolbar>

      {requests.length ? <RequestQueue requests={requests} /> : null}

      {toClose.length && canWrite ? (
        <section
          id="to-close"
          aria-labelledby="to-close-title"
          className="bg-surface border-border shadow-card mb-6 scroll-mt-28 overflow-hidden rounded-xl border sm:mb-8"
        >
          <div className="bg-warning/8 border-border flex items-start gap-3 border-b px-4 py-3.5 sm:px-5">
            <span className="bg-warning/15 text-warning mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full">
              <Clock className="size-3.5" strokeWidth={2} aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 id="to-close-title" className="text-[15px] leading-6 font-medium">
                {t("toCloseTitle")} <span className="text-muted tabular font-normal">· {toClose.length}</span>
              </h2>
              <p className="text-muted text-[13px]">{t("toCloseBody")}</p>
            </div>
          </div>
          <ul className="divide-border divide-y">
            {toClose.map((f) => (
              <li key={f.id} className="flex flex-col gap-3 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:gap-6">
                <div className="min-w-0 flex-1">
                  <Link href={`/admin/flights/${f.id}`} className="font-medium hover:underline">
                    {f.fromAirport} <span className="text-muted">→</span> {f.toAirport}
                  </Link>
                  <p className="text-muted truncate text-[13px] first-letter:uppercase">
                    {format.dateTime(f.departsAt, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                    {time(f.departsAt)} · {f.registration} · {f.ownerName ?? t("noShare")}
                  </p>
                </div>
                <FlightRowActions
                  id={f.id}
                  status={f.status}
                  departed={f.departsAt <= now}
                  complete={completeFlightAction.bind(null, f.id)}
                  cancel={cancelFlightAction.bind(null, f.id)}
                  plannedMinutes={planned(f)}
                  ownerName={f.ownerName}
                  startOpen
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          icon={PlaneTakeoff}
          title={view === "upcoming" ? t("emptyUpcomingTitle") : t("emptyPastTitle")}
          body={view === "upcoming" ? t("emptyUpcomingBody") : t("emptyPastBody")}
        />
      ) : (
        <div className="bg-surface border-border shadow-card overflow-hidden rounded-xl border">
          <FlightHead labels={[t("columns.time"), t("columns.route"), t("columns.aircraft"), t("columns.billedTo")]} />
          {[...groups].map(([key, flights]) => (
            <section key={key} aria-labelledby={`day-${key}`}>
              <h2
                id={`day-${key}`}
                className="bg-surface-sunken border-border text-muted border-b px-4 py-2 text-[13px] font-medium first-letter:uppercase sm:px-5 [section:not(:first-of-type)>&]:border-t"
              >
                {dayLabel(key)}
              </h2>
              <ul className="divide-border divide-y">
                {flights.map((f) => (
                  <FlightRow
                    key={f.id}
                    f={f}
                    status={shown(f)}
                    highlight={f.id === justSaved}
                    canWrite={canWrite}
                    time={time(f.departsAt)}
                    owner={f.ownerName ?? t("noShare")}
                    flown={f.flightMinutes ? t("flown", { hours: formatHours(f.flightMinutes, locale) }) : null}
                    statusLabel={t(`statuses.${shown(f)}`)}
                    synced={f.source === "sync" ? t("synced") : null}
                    planned={planned(f)}
                    route={
                      // What's been flown reads as a boarding pass: codes, cities, time in the air.
                      view === "past" ? (
                        <RouteCodes
                          from={f.fromAirport}
                          to={f.toAirport}
                          fromCity={airport(f.fromAirport)?.city}
                          toCity={airport(f.toAirport)?.city}
                          duration={
                            f.flightMinutes || planned(f) ? formatHours(f.flightMinutes ?? planned(f)!, locale) : null
                          }
                          muted={f.status === "cancelled"}
                        />
                      ) : undefined
                    }
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {cancelled.length > 0 ? (
        <details className="group mt-6">
          <summary className="text-muted hover:text-text inline-flex cursor-pointer list-none items-center gap-1 text-[13px] font-medium [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
            {t("cancelledCount", { count: cancelled.length })}
          </summary>
          <ul className="bg-surface border-border shadow-card divide-border mt-3 divide-y overflow-hidden rounded-xl border">
            {cancelled.map((f) => (
              <FlightRow
                key={f.id}
                f={f}
                status="cancelled"
                highlight={false}
                canWrite={false}
                time={`${format.dateTime(f.departsAt, { day: "numeric", month: "short" })} · ${time(f.departsAt)}`}
                owner={f.ownerName ?? t("noShare")}
                flown={null}
                statusLabel={t("statuses.cancelled")}
                synced={null}
                planned={null}
                wideTime
              />
            ))}
          </ul>
        </details>
      ) : null}

      {hasMore ? (
        <div className="mt-6 flex justify-center">
          <Button asChild variant="outline" size="sm">
            <Link href={href({ view: "past", before: page.at(-1)!.departsAt.toISOString() }) as never}>
              {t("older")}
            </Link>
          </Button>
        </div>
      ) : null}
    </>
  );
}

/* Column widths shared by the header and the rows (from 1024 px; below, rows stack). */
const COL = {
  time: "lg:w-20",
  aircraft: "lg:w-24",
  owner: "lg:w-48",
  actions: "lg:w-44",
};

function FlightHead({ labels }: { labels: string[] }) {
  const [time, route, aircraft, owner] = labels;
  return (
    <div
      aria-hidden
      className="bg-sidebar border-border text-muted hidden h-10 items-center gap-4 border-b px-5 text-[12.5px] font-medium lg:flex"
    >
      <span className={cn("shrink-0", COL.time)}>{time}</span>
      <span className="min-w-0 flex-1">{route}</span>
      <span className={cn("shrink-0", COL.aircraft)}>{aircraft}</span>
      <span className={cn("shrink-0", COL.owner)}>{owner}</span>
      <span className={cn("shrink-0", COL.actions)} />
    </div>
  );
}

type Row = Awaited<ReturnType<typeof listFlights>>[number];

/** One flight in the list: the whole row opens it; its buttons sit above the link. */
function FlightRow({
  f,
  status,
  highlight,
  canWrite,
  time,
  owner,
  flown,
  statusLabel,
  synced,
  planned,
  route,
  wideTime = false,
}: {
  f: Row;
  status: FlightDisplayStatus;
  highlight: boolean;
  canWrite: boolean;
  time: string;
  owner: string;
  flown: string | null;
  statusLabel: string;
  synced: string | null;
  planned: number | null;
  /** Drawn in place of « CYHU → KTEB » (which stays as the link's words for screen readers). */
  route?: ReactNode;
  wideTime?: boolean;
}) {
  const departed = status === "in_flight" || status === "to_close";
  return (
    <li
      id={`flight-${f.id}`}
      className={cn(
        "hover:bg-surface-sunken relative flex scroll-mt-28 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors sm:px-5 lg:min-h-[52px] lg:flex-nowrap lg:py-2",
        highlight && "animate-highlight",
      )}
    >
      {highlight ? <ScrollIntoView /> : null}
      <span
        className={cn(
          "tabular shrink-0 text-[15px] whitespace-nowrap",
          wideTime ? "lg:w-36" : COL.time,
          f.status === "cancelled" && "text-muted",
        )}
      >
        {time}
      </span>
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1",
          // The boarding-pass route needs the row's width on a phone: it gets a line of its own.
          route && "order-last basis-full lg:order-none lg:basis-auto",
        )}
      >
        <Link
          href={`/admin/flights/${f.id}`}
          className={cn(
            "font-medium whitespace-nowrap after:absolute after:inset-0",
            route && "block max-w-[264px] min-w-0 flex-1 font-normal sm:max-w-[340px]",
            f.status === "cancelled" && "text-muted line-through",
          )}
        >
          {route ? (
            <>
              <span className="sr-only">
                {f.fromAirport} → {f.toAirport}
              </span>
              {route}
            </>
          ) : (
            <>
              {f.fromAirport} <span className="text-muted">→</span> {f.toAirport}
            </>
          )}
        </Link>
        <Badge tone={FLIGHT_STATUS_TONE[status]}>{statusLabel}</Badge>
        {synced ? <Badge>{synced}</Badge> : null}
      </div>
      <p className="text-muted order-last basis-full truncate text-[13px] lg:hidden">
        {f.registration} · {owner}
        {flown ? ` · ${flown}` : ""}
      </p>
      <span className={cn("hidden shrink-0 text-sm lg:block", COL.aircraft)}>{f.registration}</span>
      <span className={cn("hidden min-w-0 shrink-0 lg:block", COL.owner)}>
        <span className="block truncate text-sm">{owner}</span>
        {flown ? <span className="text-muted block truncate text-xs">{flown}</span> : null}
      </span>
      <div
        className={cn(
          "relative z-10 flex shrink-0 justify-end lg:min-w-44",
          canWrite ? "" : "lg:w-44",
          route && "ml-auto lg:ml-0",
        )}
      >
        {canWrite ? (
          <FlightRowActions
            id={f.id}
            status={f.status}
            departed={departed}
            complete={completeFlightAction.bind(null, f.id)}
            cancel={cancelFlightAction.bind(null, f.id)}
            plannedMinutes={planned}
            ownerName={f.ownerName}
          />
        ) : null}
      </div>
    </li>
  );
}

/**
 * Owners' requests, first thing on Flights: who, what, when, how many, how
 * long ago, and the two answers. A date that has passed with no answer says so.
 */
async function RequestQueue({ requests }: { requests: Awaited<ReturnType<typeof listPendingFlightRequests>> }) {
  const t = await getTranslations("flights.requests");
  const format = await getFormatter();
  const date = (d: string) =>
    format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const when = (d: string, hm: string | null | undefined) =>
    hm
      ? `${date(d)}, ${format.dateTime(zonedLocalToUtc(`${d}T${hm}`)!, { hour: "numeric", minute: "2-digit" })}`
      : `${date(d)} · ${t("flexible")}`;
  return (
    <section
      id="requests"
      aria-labelledby="requests-title"
      className="bg-surface border-border shadow-card mb-6 scroll-mt-28 overflow-hidden rounded-xl border sm:mb-8"
    >
      <div className="bg-accent-soft/50 border-border flex items-start gap-3 border-b px-4 py-3.5 sm:px-5">
        <span className="bg-accent-soft text-accent mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full">
          <Inbox className="size-3.5" strokeWidth={2} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="requests-title" className="text-[15px] leading-6 font-medium">
            {t("title")} <span className="text-muted tabular font-normal">· {requests.length}</span>
          </h2>
          <p className="text-muted text-[13px]">{t("body")}</p>
        </div>
      </div>
      <ul className="divide-border divide-y">
        {requests.map((r) => (
          <li
            key={r.id}
            id={`request-${r.id}`}
            className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-start lg:justify-between lg:gap-8"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="font-medium">
                  {r.from} <span className="text-muted">→</span> {r.to}
                  {r.returnDate ? (
                    <>
                      {" "}
                      <span className="text-muted">→</span> {r.from}
                    </>
                  ) : null}
                </p>
                {r.overdue ? <Badge tone="danger">{t("needsAnswer")}</Badge> : null}
                {r.flightId ? <Badge tone="accent">{t("outboundPlanned")}</Badge> : null}
              </div>
              <p className="text-muted mt-0.5 text-[13px] first-letter:uppercase">
                {when(r.date, r.time)}
                {r.returnDate ? ` · ${t("returning", { when: when(r.returnDate, r.returnTime) })}` : ""}
              </p>
              <p className="text-muted mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px]">
                <span className="text-text font-medium">{r.ownerName}</span>
                <span aria-hidden>·</span>
                <span>{r.registration}</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Users className="size-3.5" strokeWidth={1.75} aria-hidden />
                  {t("passengers", { count: r.passengers })}
                </span>
                <span aria-hidden>·</span>
                <span className="whitespace-nowrap">{t("asked", { ago: format.relativeTime(r.createdAt) })}</span>
              </p>
              {r.notes ? (
                <p className="border-border mt-2 border-l-2 pl-3 text-[13px] leading-5 whitespace-pre-wrap">
                  {r.notes}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 justify-end">
              <RequestQueueActions
                id={r.id}
                nextLeg={r.nextLeg}
                decline={declineFlightRequestAction.bind(null, r.id)}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
