import { ChevronRight, Users } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import type { FlightRequest } from "@/lib/services/flight-requests";
import { zonedLocalToUtc } from "@/lib/time";
import { cn } from "@/lib/utils";
import { DateLeaf } from "./date-leaf";
import { RequestRowActions } from "./request-row-actions";
import { RouteLabel } from "./route-label";

/** Where a request stands, as the owner reads it. */
export function requestStage(r: FlightRequest) {
  if (r.status === "declined") return "declined" as const;
  if (r.flightId) return "outboundPlanned" as const;
  return "requested" as const;
}

const TONE = { requested: "warning", outboundPlanned: "info", declined: "neutral" } as const;

/**
 * The owner's requests as itinerary rows, before their flights: what was
 * asked, where it stands ("Requested · the team usually answers within the
 * hour"), and, on Flights, what they can still do about it.
 */
export async function OwnerRequestRows({
  requests,
  compact = false,
}: {
  requests: FlightRequest[];
  /** Home's card: one line of status, the row opens Flights. */
  compact?: boolean;
}) {
  const t = await getTranslations("requestFlight");
  const format = await getFormatter();
  const day = (d: string) => new Date(`${d}T12:00:00Z`);
  const date = (d: string) =>
    format.dateTime(day(d), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const at = (d: string, time: string | null | undefined) =>
    time ? format.dateTime(zonedLocalToUtc(`${d}T${time}`)!, { hour: "numeric", minute: "2-digit" }) : null;
  const when = (d: string, time: string | null | undefined) => [date(d), at(d, time)].filter(Boolean).join(", ");

  return requests.map((r) => {
    const stage = requestStage(r);
    const status =
      stage === "declined"
        ? r.declineReason
          ? t("statusLine.declinedWhy", { reason: r.declineReason })
          : t("statusLine.declined")
        : stage === "outboundPlanned"
          ? t("statusLine.outboundPlanned")
          : t("statusLine.requested");
    const leaf = (
      <DateLeaf
        month={format.dateTime(day(r.date), { month: "short", timeZone: "UTC" }).replace(".", "")}
        day={format.dateTime(day(r.date), { day: "numeric", timeZone: "UTC" })}
        pending={stage !== "declined"}
        muted={stage === "declined"}
      />
    );
    const route = (
      <p className={cn("text-sm font-medium", stage === "declined" && "text-muted")}>
        <RouteLabel from={r.from} to={r.to} muted={stage === "declined"} />
      </p>
    );
    const badge = <Badge tone={TONE[stage]}>{t(`stages.${stage}`)}</Badge>;

    if (compact)
      return (
        <li key={r.id}>
          <Link
            href={`/flights#request-${r.id}`}
            className="hover:bg-surface-sunken flex items-center gap-4 rounded-lg px-2 py-3 transition-colors"
          >
            {leaf}
            <div className="min-w-0 flex-1">
              {route}
              <p className="text-muted mt-0.5 truncate text-[13px] first-letter:uppercase">
                {stage === "requested" ? (
                  <>
                    <span className="text-warning">{t("stages.requested")}</span> · {t("answersSoon")}
                  </>
                ) : (
                  status
                )}
              </p>
            </div>
            <ChevronRight className="text-faint size-4 shrink-0" aria-hidden />
          </Link>
        </li>
      );

    const prefill = {
      shareId: r.shareId,
      from: r.from,
      to: r.to,
      date: r.date,
      time: r.time,
      returnDate: r.returnDate,
      returnTime: r.returnTime ?? null,
      passengers: r.passengers,
      notes: r.notes,
    };
    return (
      <li
        key={r.id}
        id={`request-${r.id}`}
        className="grid scroll-mt-28 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 px-5 py-4 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center"
      >
        {leaf}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {route}
            <span className="md:hidden">{badge}</span>
          </div>
          <p className="text-muted mt-1 text-[13px] first-letter:uppercase">
            {when(r.date, r.time)}
            {r.returnDate ? (
              <>
                {" "}
                <span aria-hidden>·</span> {t("returning", { when: when(r.returnDate, r.returnTime) })}
              </>
            ) : null}
          </p>
          <p className="text-muted mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px]">
            <span className="whitespace-nowrap">{r.registration}</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <Users className="size-3.5" strokeWidth={1.75} aria-hidden />
              {t("card.passengers", { count: r.passengers })}
            </span>
          </p>
          <p
            className={cn(
              "mt-2 text-[13px] leading-5",
              stage === "declined" ? "text-[color-mix(in_srgb,var(--danger)_72%,var(--text))]" : "text-text",
            )}
          >
            {stage === "requested" ? t("answersSoonLong") : status}
          </p>
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-1 md:flex-col md:items-end">
          <span className="hidden md:inline-flex">{badge}</span>
          <RequestRowActions
            id={r.id}
            stage={stage}
            prefill={stage === "requested" ? { ...prefill, id: r.id } : prefill}
          />
        </div>
      </li>
    );
  });
}
