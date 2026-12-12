import { CheckCircle2, ChevronRight } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FlightTimeline, type TimelineFlight } from "@/components/flights/flight-timeline";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { FleetLive } from "@/components/tracking/fleet-live";
import { AnimatedIcon, type AnimatedIconName } from "@/components/animated-icons/AnimatedIcon";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { dayStart } from "@/lib/availability-days";
import { getAdminQueue, type QueueKey } from "@/lib/services/dashboard";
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
  const [fleet, flights, queue] = await Promise.all([
    getFleetLive(db, viewer),
    listFlights(db, viewer, { from: new Date(dayStarts[0]!.getTime() - 86_400_000), to: dayStarts.at(-1)! }),
    getAdminQueue(db, viewer),
  ]);
  const firstName = viewer.name.split(" ")[0] ?? "";
  const hour = Number(
    new Intl.DateTimeFormat("en-CA", { hour: "numeric", hourCycle: "h23", timeZone: OPERATOR_TIME_ZONE }).format(now),
  );

  const planes = new Map(fleet.map((p) => [p.aircraftId, p]));
  const timeline: TimelineFlight[] = flights.map((f) => {
    const plane = planes.get(f.aircraftId);
    return {
      id: f.id,
      registration: f.registration,
      model: plane?.model ?? null,
      photo: plane?.photoUrl ?? aircraftPhoto(plane?.model ?? ""),
      uploaded: Boolean(plane?.photoUrl),
      from: f.fromAirport,
      to: f.toAirport,
      departs: f.departsAt.getTime(),
      lands:
        f.arrivesAt?.getTime() ??
        f.departsAt.getTime() + (f.flightMinutes ? f.flightMinutes * 60_000 : DEFAULT_FLIGHT_MS),
      shown: flightDisplayStatus(f, now),
      ownerName: f.ownerName,
    };
  });

  // One screen, no scrolling on a desktop: the queue, the map with the fleet beside it and the
  // day's timeline. The map takes whatever height the rest leaves (never less than it needs).
  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100dvh-10rem)] lg:min-h-[680px]">
      <header className="animate-rise">
        <h1 className="text-[26px] leading-9 font-normal tracking-[-0.015em] text-balance sm:text-[28px]">
          {t(hour >= 18 ? "greetingEvening" : "greeting", { name: firstName })}{" "}
          <span className="text-muted">{t("greetingRest")}</span>
        </h1>
      </header>

      <Queue rows={queue} />

      <FleetLive initial={fleet} className="lg:min-h-0 lg:flex-1" />

      <FlightTimeline
        flights={timeline}
        dayStarts={dayStarts.map((d) => d.getTime())}
        todayIndex={DAYS_BEFORE}
        now={now.getTime()}
      />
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
  unreportedFlights: "plane",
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
  unreportedFlights: "todo",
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
  return (
    <section aria-labelledby="queue-title">
      <h2 id="queue-title" className="sr-only">
        {t("title")}
      </h2>
      {rows.length === 0 ? (
        <p className="bg-surface border-border shadow-card text-muted flex items-center gap-3 rounded-lg border px-3 py-1.5 text-sm">
          <span className="bg-success/12 text-success flex size-8 items-center justify-center rounded-md">
            <CheckCircle2 className="size-4" strokeWidth={1.75} aria-hidden />
          </span>
          {t("empty")}
        </p>
      ) : (
        <ul className="stagger grid grid-cols-1 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]">
          {sorted.map(({ key, count, href }) => {
            const level = QUEUE_LEVEL[key];
            return (
              <li key={key}>
                <Link
                  href={href as Route}
                  className={cn(
                    "group ai-trigger bg-surface hover:bg-surface-sunken flex h-full items-center gap-3 rounded-lg border py-1.5 pr-2.5 pl-1.5 transition-colors",
                    level === "urgent" ? "border-danger/35" : "border-border",
                  )}
                >
                  <span
                    className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", LEVEL_TILE[level])}
                  >
                    <AnimatedIcon name={QUEUE_ICON[key]} size={16} />
                  </span>
                  {/* Two lines if it needs them: the part that says what to do is never cut off. */}
                  <span className="line-clamp-2 min-w-0 flex-1 text-[13px] leading-snug">
                    <span className="tabular text-text font-semibold">{count}</span>{" "}
                    <span className="text-muted">{t(key, { count })}</span>
                    {level === "urgent" ? <span className="sr-only"> ({t("urgent")})</span> : null}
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
