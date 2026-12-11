import { CheckCircle2, ChevronRight, PlaneTakeoff } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { FlightRowActions } from "@/components/admin/flight-row-actions";
import { FleetLive } from "@/components/tracking/fleet-live";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { AnimatedIcon, type AnimatedIconName } from "@/components/animated-icons/AnimatedIcon";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { dayStart } from "@/lib/availability-days";
import { getAdminQueue, getAdminStats, type QueueKey } from "@/lib/services/dashboard";
import { listFlights } from "@/lib/services/flights";
import { getFleetLive } from "@/lib/services/tracking";
import { cancelFlightAction, completeFlightAction } from "./flights/actions";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { FLIGHT_STATUS_TONE, flightDisplayStatus } from "@/lib/flight-status";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("dashboard") };
}

export default async function AdminDashboardPage() {
  const viewer = await requireStaff();
  const t = await getTranslations("adminDashboard");
  const tf = await getTranslations("flights");
  const format = await getFormatter();
  const todayStart = dayStart(zonedDay(new Date()));
  const [stats, fleet, today, queue] = await Promise.all([
    getAdminStats(db, viewer, todayStart),
    getFleetLive(db, viewer),
    listFlights(db, viewer, { from: todayStart, to: new Date(todayStart.getTime() + 86_400_000) }),
    getAdminQueue(db, viewer),
  ]);
  const airborne = fleet.filter((a) => a.state === "in_flight").length;
  const firstName = viewer.name.split(" ")[0] ?? "";
  const date = format.dateTime(new Date(), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: OPERATOR_TIME_ZONE,
  });

  const queued = (key: QueueKey) => queue.find((r) => r.key === key)?.count ?? 0;
  // Those whose day is money (finance: the books, not the fleet) start with it, even when it's all done.
  const moneyLead =
    can(viewer, "finance:write") && !can(viewer, "fleet:write")
      ? ([
          { key: "flightReports", href: "/admin/flight-reports" },
          { key: "toInvoice", href: "/admin/flight-reports#to-invoice" },
          { key: "overdueInvoices", href: "/admin/invoices?status=issued" },
        ] as const)
      : null;
  const now = new Date();

  const canOperate = can(viewer, "operations:write");
  const time = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: OPERATOR_TIME_ZONE });

  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      <div>
        <header className="animate-rise">
          <p className="text-muted text-sm">
            {t("hello", { name: firstName })} · <span className="inline-block first-letter:uppercase">{date}</span>
          </p>
          <h1 className="mt-1.5 text-[28px] leading-9 font-normal tracking-[-0.015em] text-balance sm:text-[32px] sm:leading-10">
            {t("heroLight")} <span className="text-muted">{t("heroNow")}</span>
          </h1>
        </header>
        {/* Mercury's Send · Request · Transfer: the day's usual moves, as pills. Finance's are its own queue. */}
        {moneyLead ? (
          <nav aria-label={t("actions.label")} className="mt-5 flex flex-wrap gap-2">
            {moneyLead.map(({ key, href }, i) => (
              <Button key={key} asChild size="sm" variant={i === 0 ? "primary" : "secondary"}>
                <Link href={href as Route}>{t(`money.${key}`, { count: queued(key) })}</Link>
              </Button>
            ))}
          </nav>
        ) : canOperate || can(viewer, "owners:invite") ? (
          <nav aria-label={t("actions.label")} className="mt-5 flex flex-wrap gap-2">
            {canOperate ? (
              <>
                <Button asChild size="sm">
                  <Link href="/admin/flights/new" className="ai-trigger">
                    <AnimatedIcon name="planeTakeoff" size={16} />
                    {t("newFlight")}
                  </Link>
                </Button>
                <Button asChild size="sm" variant="secondary">
                  <Link href="/admin/maintenance/new" className="ai-trigger">
                    <AnimatedIcon name="wrench" size={16} />
                    {t("actions.newMaintenance")}
                  </Link>
                </Button>
              </>
            ) : null}
            {can(viewer, "owners:invite") ? (
              <Button asChild size="sm" variant="secondary">
                <Link href="/admin/invitations" className="ai-trigger">
                  <AnimatedIcon name="mail" size={16} />
                  {t("actions.inviteOwner")}
                </Link>
              </Button>
            ) : null}
          </nav>
        ) : null}
      </div>

      <Queue rows={queue} />

      <Card aria-labelledby="today-title" className="p-0 sm:p-0">
        <CardHeader
          id="today-title"
          title={t("todayTitle")}
          description={t("todayCount", { count: today.length })}
          className="mb-0 px-5 pt-5 pb-4 sm:px-6 sm:pt-6"
          actions={
            <Button asChild size="sm" variant="ghost" className="text-muted hover:text-text -mr-2">
              <Link href="/admin/flights">
                {t("allFlights")}
                <ChevronRight aria-hidden />
              </Link>
            </Button>
          }
        />
        {today.length === 0 ? (
          <div className="border-border text-muted flex items-center gap-3 border-t px-5 py-8 text-sm sm:px-6">
            <span className="bg-surface-muted flex size-9 items-center justify-center rounded-full">
              <PlaneTakeoff className="size-4" strokeWidth={1.75} aria-hidden />
            </span>
            {t("todayEmpty")}
          </div>
        ) : (
          <ol className="border-border divide-border divide-y border-t">
            {today.map((f) => {
              const shown = flightDisplayStatus(f, now);
              const closeHere = canOperate && f.status === "scheduled" && f.departsAt <= now;
              return (
                <li
                  key={f.id}
                  className="hover:bg-surface-sunken relative flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:gap-6 sm:px-6"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-6">
                    {/* The leg as an itinerary: departure, a hairline with a dot at each end, arrival. */}
                    <div className="w-16 shrink-0 sm:w-20">
                      <p className="tabular text-[15px] leading-6 font-medium whitespace-nowrap">{time(f.departsAt)}</p>
                      {f.arrivesAt ? (
                        <p className="tabular text-muted text-xs whitespace-nowrap">
                          <span aria-hidden>→ {time(f.arrivesAt)}</span>
                          <span className="sr-only">{t("arrives", { time: time(f.arrivesAt) })}</span>
                        </p>
                      ) : null}
                    </div>
                    <span
                      aria-hidden
                      className={cn(
                        "hidden size-2 shrink-0 rounded-full sm:block",
                        f.status === "completed"
                          ? "bg-success"
                          : f.status === "cancelled"
                            ? "bg-faint"
                            : shown === "in_flight"
                              ? "bg-live"
                              : "bg-accent",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/flights/${f.id}`}
                        className={cn(
                          "block font-medium after:absolute after:inset-0",
                          f.status === "cancelled" && "text-muted line-through",
                        )}
                      >
                        {f.fromAirport} <span className="text-muted">→</span> {f.toAirport}
                      </Link>
                      <span className="text-muted block truncate text-[13px]">
                        {f.registration} · {f.ownerName ?? tf("noShare")}
                      </span>
                    </div>
                  </div>
                  <div className="relative z-10 flex shrink-0 items-center gap-2 pl-20 sm:pl-0">
                    <Badge tone={FLIGHT_STATUS_TONE[shown]}>{tf(`statuses.${shown}`)}</Badge>
                    {/* Departed but still "Prévu": close it right here. */}
                    {closeHere ? (
                      <FlightRowActions
                        id={f.id}
                        status={f.status}
                        departed
                        complete={completeFlightAction.bind(null, f.id)}
                        cancel={cancelFlightAction.bind(null, f.id)}
                        plannedMinutes={
                          f.arrivesAt ? Math.round((f.arrivesAt.getTime() - f.departsAt.getTime()) / 60_000) : null
                        }
                        ownerName={f.ownerName}
                      />
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      <FleetLive initial={fleet} />

      {/* Today's flights are listed above: the strip keeps what the page doesn't already show. */}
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

/** "À traiter": what needs someone today, most urgent first, each a compact card with its count and a way in. */
async function Queue({ rows }: { rows: { key: QueueKey; count: number; href: string }[] }) {
  const t = await getTranslations("adminDashboard.queue");
  return (
    <section aria-labelledby="queue-title">
      <h2 id="queue-title" className="mb-3 text-[17px] leading-7 font-medium tracking-[-0.005em]">
        {t("title")}
      </h2>
      {rows.length === 0 ? (
        <p className="bg-surface border-border shadow-card text-muted flex items-center gap-3 rounded-xl border px-5 py-4 text-sm">
          <span className="bg-success/12 text-success flex size-8 items-center justify-center rounded-full">
            <CheckCircle2 className="size-4" strokeWidth={1.75} aria-hidden />
          </span>
          {t("empty")}
        </p>
      ) : (
        <ul className="stagger grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
          {rows.map(({ key, count, href }) => (
            <li key={key}>
              <Link
                href={href as Route}
                className="group ai-trigger bg-surface border-border shadow-card hover:border-faint relative flex h-full items-start gap-3.5 rounded-xl border p-4 transition-colors sm:items-center"
              >
                <span className="bg-surface-muted text-muted group-hover:text-text hidden size-9 shrink-0 items-center justify-center rounded-full transition-colors sm:flex">
                  <AnimatedIcon name={QUEUE_ICON[key]} size={17} />
                </span>
                <span className="min-w-0 flex-1 pr-4 sm:pr-0">
                  <span className="tabular block text-xl leading-7 font-normal tracking-[-0.01em]">{count}</span>
                  <span className="text-muted block text-[13px] leading-snug">{t(key, { count })}</span>
                </span>
                <ChevronRight
                  className="text-faint group-hover:text-text absolute top-4 right-3 size-4 shrink-0 transition-[color,transform] group-hover:translate-x-0.5 sm:static"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
