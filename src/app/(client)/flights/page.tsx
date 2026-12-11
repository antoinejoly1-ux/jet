import { ChevronRight, PlaneLanding, PlaneTakeoff } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { LiveDot } from "@/components/ui/live-dot";
import { DateLeaf } from "@/components/flights/date-leaf";
import { RequestFlightButton } from "@/components/flights/request-flight";
import { RouteLabel } from "@/components/flights/route-label";
import { EmptyState } from "@/components/ui/empty-state";
import { DownloadLink } from "@/components/ui/download-link";
import { PageHeader } from "@/components/ui/page-header";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours } from "@/lib/format";
import { listOpenFlightRequests } from "@/lib/services/flight-requests";
import { listOwnerFlights } from "@/lib/services/flights";
import { OPERATOR_TIME_ZONE, zonedLocalToUtc } from "@/lib/time";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("flights") };
}

const TONE = { scheduled: "accent", completed: "success", cancelled: "neutral" } as const;

/** "2026-12" in the operator's zone, so a flight late on the 31st stays in its month. */
const monthKey = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: OPERATOR_TIME_ZONE })
    .format(d)
    .slice(0, 7);

/**
 * The owner's flights as an itinerary (TravelPerk, Mindtrip): what's coming,
 * then what's done, each grouped by month in a hairline card, one row per leg.
 */
export default async function OwnerFlightsPage() {
  const viewer = await requireAccess();
  const t = await getTranslations("ownerFlights");
  const tf = await getTranslations("flights");
  const format = await getFormatter();
  const locale = await getLocale();
  const tr = await getTranslations("requestFlight");
  const [{ upcoming, past }, requests] = await Promise.all([
    listOwnerFlights(db, viewer),
    listOpenFlightRequests(db, viewer),
  ]);
  const now = new Date();
  const leafMonth = (d: Date) => format.dateTime(d, { month: "short" }).replace(".", "");
  const clock = (d: Date) =>
    format.dateTime(d, { weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

  type Row = (typeof upcoming)[number];
  const byMonth = (rows: Row[]) => {
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      const k = monthKey(r.departsAt);
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return [...groups.entries()];
  };
  const monthTitle = (key: string) =>
    format.dateTime(new Date(`${key}-15T12:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });

  const monthHeader = (title: string, count: number) => (
    <div className="bg-sidebar border-border flex h-10 items-center justify-between border-b px-5 text-[13px]">
      <span className="font-medium first-letter:uppercase">{title}</span>
      <span className="text-muted">{t("count", { count })}</span>
    </div>
  );

  const flightRow = (f: Row) => {
    const flying = f.status === "scheduled" && f.departsAt <= now;
    const cancelled = f.status === "cancelled";
    const duration = f.flightMinutes && f.status === "completed" ? formatHours(f.flightMinutes, locale) : null;
    return (
      <li key={f.id}>
        <Link
          href={`/flights/${f.id}`}
          className="hover:bg-surface-sunken grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-3.5 transition-colors md:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_5.5rem_6rem_auto]"
        >
          <DateLeaf
            month={leafMonth(f.departsAt)}
            day={format.dateTime(f.departsAt, { day: "numeric" })}
            muted={cancelled}
          />
          <div className="min-w-0">
            <p className={cn("text-sm font-medium", cancelled && "text-muted line-through")}>
              <RouteLabel from={f.fromAirport} to={f.toAirport} />
            </p>
            <p className="text-muted mt-0.5 text-[13px] first-letter:uppercase md:hidden">
              {clock(f.departsAt)} · <span className="whitespace-nowrap">{f.registration}</span>
            </p>
          </div>
          <p className="text-muted hidden text-[13px] first-letter:uppercase md:block">{clock(f.departsAt)}</p>
          <p className="text-muted hidden text-[13px] whitespace-nowrap md:block">{f.registration}</p>
          <p className="tabular hidden text-right text-sm md:block">
            {duration ?? <span className="text-muted">—</span>}
          </p>
          <div className="flex items-center justify-end gap-2">
            {flying ? (
              <Badge tone="success" className="gap-1.5">
                <LiveDot className="size-2" />
                {t("inFlight")}
              </Badge>
            ) : (
              <Badge tone={TONE[f.status]} className={cn(duration && "hidden md:inline-flex")}>
                {tf(`statuses.${f.status}`)}
              </Badge>
            )}
            {/* Phones: a flown leg shows its time on the right, like an amount in a statement. */}
            {duration ? <span className="tabular text-sm md:hidden">{duration}</span> : null}
            <ChevronRight className="text-faint hidden size-4 shrink-0 sm:block" aria-hidden />
          </div>
        </Link>
      </li>
    );
  };

  const months = (rows: Row[]) => (
    <div className="bg-surface border-border shadow-card overflow-hidden rounded-xl border">
      {byMonth(rows).map(([key, list], i) => (
        <div key={key} className={cn(i > 0 && "border-border border-t")}>
          {monthHeader(monthTitle(key), list.length)}
          <ul className="divide-border divide-y">{list.map(flightRow)}</ul>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            {upcoming.length || past.length ? (
              <DownloadLink href="/flights/export">{t("exportCsv")}</DownloadLink>
            ) : null}
            <RequestFlightButton>
              <PlaneTakeoff aria-hidden />
              {tr("open")}
            </RequestFlightButton>
          </>
        }
      />
      <div className="flex flex-col gap-8 sm:gap-10">
        <section aria-labelledby="upcoming" className="flex flex-col gap-3">
          <h2 id="upcoming" className="text-[17px] leading-6 font-medium">
            {t("upcoming")}
          </h2>
          {requests.length ? (
            <div className="bg-surface border-border shadow-card overflow-hidden rounded-xl border">
              {monthHeader(t("requestsTitle"), requests.length)}
              <ul className="divide-border divide-y">
                {requests.map((r) => {
                  const d = new Date(`${r.date}T12:00:00`);
                  return (
                    <li
                      key={r.id}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-3.5"
                    >
                      <DateLeaf month={leafMonth(d)} day={format.dateTime(d, { day: "numeric" })} pending />
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          <RouteLabel from={r.from} to={r.to} />
                        </p>
                        <p className="text-muted mt-0.5 text-[13px] first-letter:uppercase">
                          {format.dateTime(d, { weekday: "long", day: "numeric", month: "long" })}
                          {r.time
                            ? ` · ${format.dateTime(zonedLocalToUtc(`${r.date}T${r.time}`)!, { hour: "numeric", minute: "2-digit" })}`
                            : ""}{" "}
                          · <span className="whitespace-nowrap">{r.registration}</span>
                        </p>
                      </div>
                      <Badge tone="warning">{tr("pending")}</Badge>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {upcoming.length === 0 && requests.length === 0 ? (
            <EmptyState
              icon={PlaneTakeoff}
              title={t("noUpcomingTitle")}
              body={t("noUpcomingBody")}
              action={<RequestFlightButton variant="accent">{tr("open")}</RequestFlightButton>}
            />
          ) : upcoming.length ? (
            months(upcoming)
          ) : null}
        </section>
        <section aria-labelledby="past" className="flex flex-col gap-3">
          <h2 id="past" className="text-[17px] leading-6 font-medium">
            {t("past")}
          </h2>
          {past.length === 0 ? (
            <EmptyState icon={PlaneLanding} title={t("noPastTitle")} body={t("noPastBody")} />
          ) : (
            months(past)
          )}
        </section>
      </div>
    </>
  );
}
