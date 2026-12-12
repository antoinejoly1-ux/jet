import {
  Ban,
  ClipboardCheck,
  FileText,
  Fuel,
  IdCard,
  PlaneLanding,
  PlaneTakeoff,
  Timer,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { FlightRowActions } from "@/components/admin/flight-row-actions";
import { RouteMap } from "@/components/tracking/route-map";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DetailHeader } from "@/components/admin/page-parts";
import { LiveDot } from "@/components/ui/live-dot";
import { PersonAvatar } from "@/components/ui/person";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours, formatMoney } from "@/lib/format";
import { NotFoundError } from "@/lib/services/errors";
import { getFlightDetail } from "@/lib/services/flight-detail";
import { FLIGHT_STATUS_TONE, flightDisplayStatus } from "@/lib/flight-status";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { cancelFlightAction, completeFlightAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("flightDetail"))("title") };
}

const REPORT_TONE = { submitted: "accent", returned: "warning", approved: "success" } as const;

/** A flight opened from the list: the route on the map, the times, and what the pilot reported. */
export default async function FlightDetailPage({ params }: PageProps<"/admin/flights/[id]">) {
  const viewer = await requireStaff();
  const { id } = await params;
  const t = await getTranslations("flightDetail");
  const tf = await getTranslations("flights");
  const tr = await getTranslations("flightReports");
  const tp = await getTranslations("pilot.form");
  const tfr = await getTranslations("flightReports");
  const format = await getFormatter();
  const { flight, photoUrl, route, inAir, report, expenses, seesMoney } = await getFlightDetail(db, viewer, id).catch(
    (e) => (e instanceof NotFoundError ? notFound() : Promise.reject(e)),
  );
  const when = (d: Date) =>
    format.dateTime(d, {
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "numeric",
      minute: "2-digit",
      timeZone: OPERATOR_TIME_ZONE,
    });
  const time = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: OPERATOR_TIME_ZONE });
  const canOperate = can(viewer, "operations:write");
  // The same status the list and the aircraft page show: « En vol », « À clôturer »…
  const shown = flightDisplayStatus(flight);
  const minutes =
    flight.flightMinutes ??
    (flight.arrivesAt ? Math.round((flight.arrivesAt.getTime() - flight.departsAt.getTime()) / 60_000) : null);

  return (
    <>
      <DetailHeader
        back={{ href: "/admin/flights", label: t("back") }}
        title={
          <>
            {flight.fromAirport} <span className="text-muted">→</span> {flight.toAirport}
          </>
        }
        badges={
          inAir ? (
            <Badge tone="accent" className="gap-1.5">
              <LiveDot tone="live" /> {t("inAir")}
            </Badge>
          ) : (
            <Badge tone={FLIGHT_STATUS_TONE[shown]}>{tf(`statuses.${shown}`)}</Badge>
          )
        }
        meta={
          <>
            <Link href={`/admin/aircraft/${flight.aircraftId}`} className="text-text hover:underline">
              {flight.registration}
            </Link>
            <span aria-hidden> · </span>
            {flight.model}
            <span aria-hidden> · </span>
            <span className="inline-block first-letter:uppercase">{when(flight.departsAt)}</span>
          </>
        }
        actions={
          canOperate ? (
            <FlightRowActions
              id={flight.id}
              status={flight.status}
              departed={flight.departsAt <= new Date()}
              complete={completeFlightAction.bind(null, flight.id)}
              cancel={cancelFlightAction.bind(null, flight.id)}
              plannedMinutes={minutes}
              ownerName={flight.ownerName}
            />
          ) : null
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
        <div className="border-border bg-surface shadow-card relative h-72 overflow-hidden rounded-xl border sm:h-96 lg:h-[420px]">
          {route ? (
            <RouteMap route={route} label={`${flight.fromAirport} → ${flight.toAirport}`} />
          ) : (
            <p className="text-muted flex h-full items-center justify-center text-sm">{t("noMap")}</p>
          )}
        </div>

        <Card aria-labelledby="summary-title" className="overflow-hidden">
          {/* The aircraft flying it, big enough to recognise at a glance. */}
          <Link
            href={`/admin/aircraft/${flight.aircraftId}`}
            className="group bg-surface-muted relative -mx-5 -mt-5 mb-5 block aspect-[16/9] overflow-hidden sm:-mx-6 sm:-mt-6 sm:mb-5"
          >
            <Image
              src={photoUrl ?? aircraftPhoto(flight.model)}
              unoptimized={Boolean(photoUrl)}
              alt={flight.model}
              fill
              priority
              sizes="340px"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
            <span className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" aria-hidden />
            <span className="absolute inset-x-0 bottom-0 p-4 text-white">
              <span className="block text-lg leading-tight font-semibold">{flight.registration}</span>
              <span className="block truncate text-[13px] text-white/80">{flight.model}</span>
            </span>
          </Link>
          <CardHeader id="summary-title" title={t("summary")} />
          <dl className="divide-border border-border divide-y border-t text-sm">
            <Fact icon={<PlaneTakeoff className="size-4" />} label={t("departure")}>
              {flight.fromAirport} · {time(flight.departsAt)}
            </Fact>
            <Fact icon={<PlaneLanding className="size-4" />} label={t("arrival")}>
              {flight.arrivesAt ? `${flight.toAirport} · ${time(flight.arrivesAt)}` : flight.toAirport}
            </Fact>
            <Fact icon={<Timer className="size-4" />} label={t("flightTime")}>
              {minutes != null ? formatHours(minutes, viewer.locale) : "—"}
              {flight.status === "scheduled" && minutes != null ? (
                <span className="text-muted"> · {t("planned")}</span>
              ) : null}
            </Fact>
            <Fact icon={<UserRound className="size-4" />} label={t("billedTo")}>
              {flight.ownerName ?? tf("noShare")}
            </Fact>
            <Fact icon={<IdCard className="size-4" />} label={tf("pilot")}>
              {flight.pilotName ? (
                <span className="inline-flex items-center gap-2">
                  <PersonAvatar name={flight.pilotName} image={flight.pilotImage} />
                  {flight.pilotName}
                </span>
              ) : (
                <span className="text-muted">{tf("noPilot")}</span>
              )}
            </Fact>
            {flight.status === "cancelled" && flight.cancelReason ? (
              <Fact icon={<Ban className="size-4" />} label={t("cancelReason")}>
                {flight.cancelReason}
              </Fact>
            ) : null}
          </dl>
        </Card>
      </div>

      <Card aria-labelledby="report-title" className="mt-4 lg:mt-5">
        <CardHeader
          id="report-title"
          className="flex-wrap"
          title={t("reportTitle")}
          actions={
            report && seesMoney ? (
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="secondary">
                  <Link href={`/admin/flight-reports/${report.id}`}>
                    <ClipboardCheck aria-hidden />
                    {t("openReport")}
                  </Link>
                </Button>
                {report.invoiceId ? (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`/admin/invoices/${report.invoiceId}`}>
                      <FileText aria-hidden />
                      {t("openInvoice")}
                    </Link>
                  </Button>
                ) : null}
              </div>
            ) : null
          }
        />
        {!report ? (
          <p className="text-muted text-sm">{flight.status === "cancelled" ? t("noReportCancelled") : t("noReport")}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone={REPORT_TONE[report.status]}>{tr(`statuses.${report.status}`)}</Badge>
              <span className="text-muted inline-flex items-center gap-2 text-sm">
                {report.pilotName ? <PersonAvatar name={report.pilotName} image={report.pilotImage} /> : null}
                {t("filedBy", {
                  pilot: report.pilotName ?? tr("unknownPilot"),
                  date: format.dateTime(report.submittedAt, { dateStyle: "medium", timeZone: OPERATOR_TIME_ZONE }),
                })}
              </span>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-muted text-[13px]">{tp("flightTime")}</dt>
                <dd className="tabular mt-1 text-2xl">{formatHours(report.flightMinutes, viewer.locale)}</dd>
              </div>
              <div>
                <dt className="text-muted flex items-center gap-1 text-[13px]">
                  <Fuel className="size-3" aria-hidden /> {tp("fuelLitres")}
                </dt>
                <dd className="tabular mt-1 text-2xl">{report.fuelLitres ?? "—"}</dd>
              </div>
            </dl>
            {report.notes ? <p className="text-muted mt-4 text-sm whitespace-pre-line">{report.notes}</p> : null}
            {expenses.length ? (
              <ul className="divide-border border-border mt-5 divide-y border-t">
                {expenses.map((e) => (
                  <li key={e.id} className="flex items-center gap-4 py-3">
                    {e.receiptFileId ? (
                      <a
                        href={`/files/${e.receiptFileId}?inline=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="border-border bg-surface-muted flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border"
                        aria-label={tr("openReceipt", { category: tp(`categories.${e.category}`) })}
                      >
                        {e.receiptType?.startsWith("image/") ? (
                          // A signed, short-lived link: next/image can't optimise it.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/files/${e.receiptFileId}?inline=1`} alt="" className="size-full object-cover" />
                        ) : (
                          <FileText className="text-muted size-5" aria-hidden />
                        )}
                      </a>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{tp(`categories.${e.category}`)}</p>
                      <p className="text-muted text-[13px]">
                        {tfr(`payers.${e.paidBy}`)}
                        {e.note ? ` · ${e.note}` : ""}
                      </p>
                    </div>
                    {e.amountCents != null ? (
                      <span className="tabular text-sm">{formatMoney(e.amountCents, "CAD", viewer.locale)}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </Card>
    </>
  );
}

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3 last:pb-0">
      <span
        className="bg-surface-muted text-muted flex size-8 shrink-0 items-center justify-center rounded-full"
        aria-hidden
      >
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-muted text-[13px]">{label}</dt>
        <dd>{children}</dd>
      </div>
    </div>
  );
}
