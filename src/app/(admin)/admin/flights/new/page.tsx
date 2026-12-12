import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Check, Users } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { zonedLocalToUtc } from "@/lib/time";
import { cn } from "@/lib/utils";
import { flightFormOptions } from "@/components/admin/flight-options";
import { FlightForm } from "@/components/admin/flight-form";
import { BackLink, FormPage } from "@/components/admin/page-parts";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getFlightRequest } from "@/lib/services/flight-requests";
import { getFlight } from "@/lib/services/flights";
import { scheduleFlightAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("flights"))("newTitle") };
}

export default async function NewFlightPage({ searchParams }: PageProps<"/admin/flights/new">) {
  const viewer = await requireStaff();
  if (!can(viewer, "operations:write")) redirect("/admin/flights");
  const t = await getTranslations("flights");
  const sp = await searchParams;
  const requestId = typeof sp.request === "string" ? sp.request : undefined;
  const returnOf = typeof sp.returnOf === "string" ? sp.returnOf : undefined;
  const aircraftParam = typeof sp.aircraft === "string" ? sp.aircraft : undefined;
  const [options, request, outbound] = await Promise.all([
    flightFormOptions(viewer),
    requestId ? getFlightRequest(db, viewer, requestId).catch(() => null) : null,
    returnOf ? getFlight(db, viewer, returnOf).catch(() => null) : null,
  ]);
  // Planned from an owner's request: everything they asked for is already filled in, one leg at a time.
  const open = request?.status === "requested";
  const leg = request?.flightId ? "return" : "outbound";
  const at = (date: string | null, time: string | null | undefined) => (date ? `${date}T${time ?? "09:00"}` : "");
  const defaults = request
    ? leg === "return"
      ? {
          aircraftId: request.aircraftId,
          shareId: request.shareId,
          fromAirport: request.to,
          toAirport: request.from,
          departsAt: at(request.returnDate, request.returnTime),
          arrivesAt: "",
        }
      : {
          aircraftId: request.aircraftId,
          shareId: request.shareId,
          fromAirport: request.from,
          toAirport: request.to,
          departsAt: at(request.date, request.time),
          arrivesAt: "",
        }
    : outbound
      ? {
          // The return leg: same aircraft and owner, the airports swapped.
          aircraftId: outbound.aircraftId,
          shareId: outbound.shareId ?? "none",
          fromAirport: outbound.toAirport,
          toAirport: outbound.fromAirport,
          departsAt: "",
          arrivesAt: "",
          // Usually the same crew brings them home.
          pilotUserId: outbound.pilotUserId ?? "",
          passengers: outbound.passengers ? String(outbound.passengers) : "",
        }
      : aircraftParam
        ? { aircraftId: aircraftParam, shareId: "", fromAirport: "", toAirport: "", departsAt: "", arrivesAt: "" }
        : undefined;
  return (
    <FormPage>
      <div className="mb-3">
        <BackLink href={request ? "/admin/flights#requests" : "/admin/flights"}>{t("title")}</BackLink>
      </div>
      <PageHeader
        title={
          request
            ? leg === "return" && open
              ? t("planReturnTitle", { owner: request.ownerName })
              : t("planRequestTitle", { owner: request.ownerName })
            : outbound
              ? t("returnTitle", { route: `${outbound.toAirport} → ${outbound.fromAirport}` })
              : t("newTitle")
        }
        description={
          request
            ? leg === "return" && open
              ? t("planReturnSubtitle")
              : t("planRequestSubtitle")
            : outbound
              ? t("returnSubtitle")
              : t("newSubtitle")
        }
      />
      {request ? <RequestSummary request={request} leg={leg} open={open} /> : null}
      <FlightForm
        action={scheduleFlightAction}
        {...options}
        defaults={defaults}
        requestId={open ? requestId : undefined}
        leg={open ? leg : undefined}
        returnFirst={open && leg === "outbound" && Boolean(request?.returnDate)}
        allowReturn={!open || (leg === "outbound" && Boolean(request?.returnDate))}
      />
    </FormPage>
  );
}

/** What the owner asked for, beside the form: the times as they gave them, passengers and notes. */
async function RequestSummary({
  request,
  leg,
  open,
}: {
  request: Awaited<ReturnType<typeof getFlightRequest>>;
  leg: "outbound" | "return";
  open: boolean;
}) {
  const t = await getTranslations("flights.requests");
  const tc = await getTranslations("requestFlight.card");
  const format = await getFormatter();
  const day = (d: string) =>
    format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
  const time = (d: string, hm: string | null | undefined, code: string) =>
    hm
      ? t("localAt", {
          time: format.dateTime(zonedLocalToUtc(`${d}T${hm}`)!, { hour: "numeric", minute: "2-digit" }),
          code,
        })
      : t("flexible");
  const legs = [
    {
      key: "outbound",
      label: t("legOutbound"),
      from: request.from,
      to: request.to,
      date: request.date,
      time: request.time,
    },
    ...(request.returnDate
      ? [
          {
            key: "return",
            label: t("legReturn"),
            from: request.to,
            to: request.from,
            date: request.returnDate,
            time: request.returnTime,
          },
        ]
      : []),
  ];
  return (
    <section
      aria-labelledby="request-summary"
      className="bg-surface border-border shadow-card mb-6 overflow-hidden rounded-xl border sm:mb-8"
    >
      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
        <h2 id="request-summary" className="text-[15px] leading-6 font-medium">
          {t("summaryTitle")} · {request.registration}
        </h2>
        <p className="text-muted text-[13px]">
          {t("requestedBy", { owner: request.ownerName, ago: format.relativeTime(request.createdAt) })}
        </p>
      </div>
      {!open ? (
        <p className="bg-warning/8 border-border border-b px-4 py-2.5 text-[13px] sm:px-5">
          {t("closed", { status: t(`status.${request.status as "scheduled" | "declined" | "withdrawn"}`) })}
        </p>
      ) : null}
      <ul className="divide-border divide-y">
        {legs.map((l) => {
          const planned = l.key === "outbound" ? request.flightId : request.returnFlightId;
          const current = open && l.key === leg;
          return (
            <li key={l.key} className={cn("flex items-center gap-4 px-4 py-3 sm:px-5", current && "bg-accent-soft/40")}>
              <span className="text-muted w-14 shrink-0 text-[13px]">{l.label}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {l.from} <span className="text-muted">→</span> {l.to}
                </p>
                <p className="text-muted text-[13px] first-letter:uppercase">
                  {day(l.date)} · {time(l.date, l.time, l.from)}
                </p>
              </div>
              {planned ? (
                <Badge tone="success">
                  <Check className="size-3" aria-hidden />
                  {tc("scheduled")}
                </Badge>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="border-border flex flex-col gap-2 border-t px-4 py-3 text-sm sm:px-5">
        <p className="text-muted flex items-center gap-2">
          <Users className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          {t("passengers", { count: request.passengers })}
        </p>
        {request.notes ? <p className="leading-relaxed whitespace-pre-wrap">{request.notes}</p> : null}
        <Link
          href={`/admin/messages/${request.conversationId}` as Route}
          className="text-muted hover:text-text w-fit text-[13px] underline-offset-4 hover:underline"
        >
          {t("thread")}
        </Link>
      </div>
    </section>
  );
}
