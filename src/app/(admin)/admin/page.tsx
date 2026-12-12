import { CheckCircle2, ChevronRight } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FlightTimeline, type TimelineFlight, type TimelineLane } from "@/components/flights/flight-timeline";
import { FleetLive } from "@/components/tracking/fleet-live";
import { AnimatedIcon, type AnimatedIconName } from "@/components/animated-icons/AnimatedIcon";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { dayStart } from "@/lib/availability-days";
import { getAdminQueue, getAdminStats, type QueueKey } from "@/lib/services/dashboard";
import { listFlights } from "@/lib/services/flights";
import { getFleetLive } from "@/lib/services/tracking";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { DEFAULT_FLIGHT_MS, flightDisplayStatus } from "@/lib/flight-status";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("dashboard") };
}

export default async function AdminDashboardPage() {
  const viewer = await requireStaff();
  const t = await getTranslations("adminDashboard");
  const now = new Date();
  const today = zonedDay(now);
  // The timeline runs from a few days back to two weeks ahead, one midnight to the next.
  const dayStarts = Array.from({ length: DAYS_BEFORE + DAYS_AFTER + 2 }, (_, i) =>
    dayStart(shiftDay(today, i - DAYS_BEFORE)),
  );
  const [stats, fleet, flights, queue] = await Promise.all([
    getAdminStats(db, viewer, dayStarts[DAYS_BEFORE]!),
    getFleetLive(db, viewer),
    listFlights(db, viewer, { from: new Date(dayStarts[0]!.getTime() - 86_400_000), to: dayStarts.at(-1)! }),
    getAdminQueue(db, viewer),
  ]);
  const airborne = fleet.filter((a) => a.state === "in_flight").length;
  const firstName = viewer.name.split(" ")[0] ?? "";
  const hour = Number(
    new Intl.DateTimeFormat("en-CA", { hour: "numeric", hourCycle: "h23", timeZone: OPERATOR_TIME_ZONE }).format(now),
  );

  const timeline: TimelineFlight[] = flights.map((f) => ({
    id: f.id,
    aircraftId: f.aircraftId,
    registration: f.registration,
    from: f.fromAirport,
    to: f.toAirport,
    departs: f.departsAt.getTime(),
    lands:
      f.arrivesAt?.getTime() ??
      f.departsAt.getTime() + (f.flightMinutes ? f.flightMinutes * 60_000 : DEFAULT_FLIGHT_MS),
    shown: flightDisplayStatus(f, now),
    ownerName: f.ownerName,
  }));
  const lanes: TimelineLane[] = fleet.map((a) => ({ id: a.aircraftId, registration: a.registration, model: a.model }));
  for (const f of flights)
    if (!lanes.some((l) => l.id === f.aircraftId))
      lanes.push({ id: f.aircraftId, registration: f.registration, model: null });
  lanes.sort((a, b) => a.registration.localeCompare(b.registration));

  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      <header className="animate-rise">
        <h1 className="text-[28px] leading-9 font-normal tracking-[-0.015em] text-balance sm:text-[32px] sm:leading-10">
          {t(hour >= 18 ? "greetingEvening" : "greeting", { name: firstName })}{" "}
          <span className="text-muted">{t("greetingRest")}</span>
        </h1>
      </header>

      <Queue rows={queue} />

      <FleetLive initial={fleet} />

      <FlightTimeline
        flights={timeline}
        lanes={lanes}
        dayStarts={dayStarts.map((d) => d.getTime())}
        todayIndex={DAYS_BEFORE}
        now={now.getTime()}
      />

      <section aria-labelledby="glance-title">
        <h2 id="glance-title" className="sr-only">
          {t("atAGlance")}
        </h2>
        <InstrumentStrip className="lg:grid-cols-3 [&>:last-child]:col-span-2 lg:[&>:last-child]:col-span-1">
          <Instrument label={t("inTheAir")} value={airborne} caption={t("ofFleet", { total: fleet.length })} />
          <Instrument label={t("flightsThisWeek")} value={stats.flightsThisWeek} href="/admin/flights" />
          <Instrument label={t("inMaintenance")} value={stats.inMaintenance} href="/admin/maintenance" />
        </InstrumentStrip>
      </section>
    </div>
  );
}

const DAYS_BEFORE = 3;
const DAYS_AFTER = 13;

/** "YYYY-MM-DD", `by` days later (calendar days, not 24-hour steps). */
function shiftDay(day: string, by: number) {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
}

const QUEUE_ICON: Record<QueueKey, AnimatedIconName> = {
  flightReports: "clipboard",
  toInvoice: "invoice",
  overdueInvoices: "clock",
  flightsToClose: "plane",
  flightRequests: "planeTakeoff",
  awaitingReply: "chat",
  maintenanceOverdue: "wrench",
  maintenanceSoon: "calendar",
  lowHours: "clock",
  ownersNeverInvited: "mail",
};

/** How pressing each item is: late or blocking first, then the day's work, then what can wait. */
const QUEUE_LEVEL: Record<QueueKey, "urgent" | "todo" | "later"> = {
  overdueInvoices: "urgent",
  maintenanceOverdue: "urgent",
  flightsToClose: "urgent",
  flightRequests: "todo",
  awaitingReply: "todo",
  flightReports: "todo",
  toInvoice: "todo",
  maintenanceSoon: "later",
  lowHours: "later",
  ownersNeverInvited: "later",
};

const LEVEL_TILE = {
  urgent: "bg-danger/12 text-danger",
  todo: "bg-accent-soft text-accent",
  later: "bg-surface-muted text-muted",
} as const;

/**
 * « À traiter »: what needs someone today, the urgent first, each with its
 * count, what it is and a way straight in.
 */
async function Queue({ rows }: { rows: { key: QueueKey; count: number; href: string }[] }) {
  const t = await getTranslations("adminDashboard.queue");
  const order = { urgent: 0, todo: 1, later: 2 } as const;
  const sorted = [...rows].sort((a, b) => order[QUEUE_LEVEL[a.key]] - order[QUEUE_LEVEL[b.key]]);
  const urgent = rows.filter((r) => QUEUE_LEVEL[r.key] === "urgent").length;
  return (
    <section aria-labelledby="queue-title">
      <div className="mb-3 flex items-baseline gap-3">
        <h2 id="queue-title" className="text-[17px] leading-7 font-medium tracking-[-0.005em]">
          {t("title")}
        </h2>
        {rows.length ? (
          <p className="text-muted text-[13px]">
            {t("summary", { count: rows.length })}
            {urgent ? <span className="text-danger"> · {t("urgentCount", { count: urgent })}</span> : null}
          </p>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="bg-surface border-border shadow-card text-muted flex items-center gap-3 rounded-xl border px-5 py-4 text-sm">
          <span className="bg-success/12 text-success flex size-8 items-center justify-center rounded-md">
            <CheckCircle2 className="size-4" strokeWidth={1.75} aria-hidden />
          </span>
          {t("empty")}
        </p>
      ) : (
        <ul className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {sorted.map(({ key, count, href }) => {
            const level = QUEUE_LEVEL[key];
            return (
              <li key={key}>
                <Link
                  href={href as Route}
                  className={cn(
                    "group ai-trigger bg-surface shadow-card hover:bg-surface-sunken relative flex h-full items-center gap-4 rounded-xl border p-4 transition-colors",
                    level === "urgent" ? "border-danger/35" : "border-border",
                  )}
                >
                  <span
                    className={cn("flex size-11 shrink-0 items-center justify-center rounded-lg", LEVEL_TILE[level])}
                  >
                    <AnimatedIcon name={QUEUE_ICON[key]} size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="tabular text-2xl leading-8 font-medium tracking-[-0.01em]">{count}</span>
                      {level === "urgent" ? (
                        <span className="text-danger text-[11px] font-semibold">{t("urgent")}</span>
                      ) : null}
                    </span>
                    <span className="text-muted block text-[13px] leading-snug">{t(key, { count })}</span>
                  </span>
                  <ChevronRight
                    className="text-faint group-hover:text-text size-4 shrink-0 transition-[color,transform] group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
