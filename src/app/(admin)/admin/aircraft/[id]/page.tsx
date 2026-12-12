import { AlertTriangle, BarChart3, Building2, ChevronRight, MailPlus, Pencil, Plus, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { History } from "@/components/admin/history";
import { DetailHeader } from "@/components/admin/page-parts";
import { AddBlockForm, RemoveBlockButton } from "@/components/admin/block-forms";
import { AddShareForm, EndShareForm } from "@/components/admin/share-forms";
import { RateForm } from "@/components/billing/rate-form";
import { ReserveBars } from "@/components/billing/reserve-bars";
import { ReserveTargetForm, ReserveWorkForm } from "@/components/billing/reserve-forms";
import { AircraftPhotoPicker } from "@/components/fleet/aircraft-photo-picker";
import { AvailabilityCalendar } from "@/components/operations/availability-calendar";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { Money } from "@/components/ui/money";
import { aircraftPhotoUrl } from "@/lib/aircraft-photo-url";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { isMonth, monthRange } from "@/lib/availability-days";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getAircraftLive } from "@/lib/services/tracking";
import { formatHours, formatMoney } from "@/lib/format";
import { getAircraft } from "@/lib/services/aircraft";
import { getAvailability } from "@/lib/services/availability";
import { listManagers } from "@/lib/services/billing";
import { NotFoundError } from "@/lib/services/errors";
import { listFlights } from "@/lib/services/flights";
import { getHoldingCompany } from "@/lib/services/holding-companies";
import { listMaintenance } from "@/lib/services/maintenance";
import { listOwners } from "@/lib/services/owners";
import { hourlyTotal, listRates, perHour, RATE_PARTS } from "@/lib/services/rates";
import { getAircraftReserves } from "@/lib/services/reserves";
import { FLIGHT_STATUS_TONE, flightDisplayStatus } from "@/lib/flight-status";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  addBlockAction,
  addShareAction,
  endShareAction,
  payFromReserveAction,
  removeBlockAction,
  setAircraftPhotoAction,
  setRateAction,
  setReserveTargetAction,
} from "../actions";

export async function generateMetadata({ params }: PageProps<"/admin/aircraft/[id]">): Promise<Metadata> {
  const { id } = await params;
  const viewer = await requireStaff();
  const detail = await getAircraft(db, viewer, id).catch(() => null);
  return { title: detail?.aircraft.registration ?? "" };
}

const STATUS_TONE = { available: "success", flying: "accent", maintenance: "warning", inactive: "neutral" } as const;
const JOB_TONE = {
  planned: "accent",
  in_progress: "warning",
  review: "warning",
  done: "success",
  cancelled: "neutral",
} as const;

/**
 * Everything about one aircraft in one place: its owners (and inviting them),
 * the company that owns it, its rate and reserves, budgets and hours, flights,
 * maintenance and availability.
 */
export default async function AircraftDetailPage({ params, searchParams }: PageProps<"/admin/aircraft/[id]">) {
  const viewer = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const month = typeof sp.month === "string" && isMonth(sp.month) ? sp.month : zonedDay(new Date()).slice(0, 7);
  const ta = await getTranslations("availability");
  const t = await getTranslations("aircraft");
  const th = await getTranslations("aircraftHub");
  const tf = await getTranslations("flights");
  const tm = await getTranslations("maintenance");
  const tr = await getTranslations("rates");
  const tres = await getTranslations("reserves");
  const format = await getFormatter();
  const {
    aircraft: plane,
    shares,
    assignedBp,
    history,
  } = await getAircraft(db, viewer, id).catch((e) => (e instanceof NotFoundError ? notFound() : Promise.reject(e)));
  // Airborne right now (from tracking, as on the dashboard and the fleet list).
  const live = await getAircraftLive(db, viewer, id).catch(() => null);
  const status = plane.status === "available" && live?.state === "in_flight" ? "flying" : plane.status;
  const canWrite = can(viewer, "fleet:write");
  const canOperate = can(viewer, "operations:write");
  const seesMoney = can(viewer, "finance:read");
  const canSetRate = can(viewer, "finance:write");
  const now = new Date();
  const { from, to } = monthRange(month);
  const [{ periods }, owners, [rates, reserves], company, managers, flights, jobs] = await Promise.all([
    getAvailability(db, viewer, id, from, to),
    canWrite ? listOwners(db, viewer) : Promise.resolve([]),
    seesMoney
      ? Promise.all([listRates(db, viewer, id), getAircraftReserves(db, viewer, id)])
      : Promise.resolve([[], null] as const),
    plane.holdingCompanyId ? getHoldingCompany(db, viewer, plane.holdingCompanyId).catch(() => null) : null,
    plane.holdingCompanyId ? listManagers(db, viewer, plane.holdingCompanyId) : Promise.resolve([]),
    listFlights(db, viewer, {
      from: new Date(now.getTime() - 60 * 86_400_000),
      to: new Date(now.getTime() + 60 * 86_400_000),
      aircraftId: id,
    }),
    listMaintenance(db, viewer, { aircraftId: id }),
  ]);
  const todayLocal = zonedDay(now);
  const current = rates.find((r) => r.effectiveFrom <= todayLocal) ?? null;
  const upcomingRates = rates.filter((r) => r.effectiveFrom > todayLocal);
  const cad = (cents: number) => formatMoney(cents, "CAD", viewer.locale);
  const dollars = (cents: number) => (cents / 100).toFixed(2).replace(".", viewer.locale === "fr" ? "," : ".");
  const active = shares.filter((s) => !s.endsOn || s.endsOn > todayLocal);
  const past = shares.filter((s) => s.endsOn && s.endsOn <= todayLocal);
  const pct = (bp: number) => format.number(bp / 10000, { style: "percent", maximumFractionDigits: 2 });
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });
  const when = (d: Date) =>
    format.dateTime(d, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZone: OPERATOR_TIME_ZONE,
    });
  const upcomingFlights = flights.filter((f) => f.departsAt >= now && f.status === "scheduled").slice(0, 5);
  const recentFlights = flights
    .filter((f) => f.departsAt < now)
    .reverse()
    .slice(0, 5);
  const openJobs = jobs.open;
  const photoUrl = aircraftPhotoUrl(plane.id, plane.photoFileId);

  const upcomingCount = flights.filter((f) => f.departsAt >= now && f.status === "scheduled").length;
  // The aircraft itself, full width: the first thing on its page is what it looks like.
  const hero = (
    <figure className="animate-rise border-border bg-surface-muted relative -mt-2 mb-6 aspect-[16/7] overflow-hidden rounded-xl border sm:mb-8 sm:aspect-[16/5]">
      <Image
        src={photoUrl ?? aircraftPhoto(plane.model)}
        unoptimized={Boolean(photoUrl)}
        alt={plane.model}
        fill
        priority
        sizes="(min-width: 1024px) 1120px, 100vw"
        className="object-cover"
      />
      <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" aria-hidden />
      <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 text-white sm:p-6">
        <span className="min-w-0">
          <span className="block truncate text-[22px] leading-tight font-semibold tracking-[-0.02em] sm:text-[32px]">
            {plane.model}
          </span>
          <span className="mt-1 block truncate text-[13px] text-white/80 sm:text-sm">
            {[plane.registration, plane.homeBase].filter(Boolean).join(" · ")}
          </span>
        </span>
      </figcaption>
    </figure>
  );
  const rowLink = "hover:bg-surface-sunken -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors";

  return (
    <>
      <DetailHeader
        back={{ href: "/admin/aircraft", label: th("back") }}
        title={plane.registration}
        badges={<Badge tone={STATUS_TONE[status]}>{t(`statuses.${status}`)}</Badge>}
        meta={[plane.model, plane.homeBase, company?.company.legalName].filter(Boolean).join(" · ")}
        actions={
          canWrite ? (
            <>
              <AircraftPhotoPicker
                save={setAircraftPhotoAction.bind(null, plane.id)}
                className="[&>label]:border-border [&>label]:bg-surface [&>label]:shadow-card [&>label]:hover:bg-surface-sunken [&>label]:h-9 [&>label]:border [&>label]:backdrop-blur-none"
              />
              <Button asChild size="md" variant="outline">
                <Link href={`/admin/aircraft/${plane.id}/edit`}>
                  <Pencil aria-hidden />
                  {t("edit")}
                </Link>
              </Button>
            </>
          ) : null
        }
      />
      {hero}

      <div className="flex flex-col gap-6 sm:gap-8">
        <InstrumentStrip>
          <Instrument
            label={th("stats.owners")}
            value={active.length}
            caption={t("assigned", { percent: pct(assignedBp) })}
            href={"#owners" as never}
          />
          {seesMoney ? (
            <Instrument
              label={th("stats.rate")}
              value={current ? <Money cents={hourlyTotal(current)} locale={viewer.locale} round /> : th("stats.noRate")}
              caption={current ? tr("perHour") : null}
              href={"#rate" as never}
            />
          ) : null}
          <Instrument
            label={th("stats.upcoming")}
            value={upcomingCount}
            caption={th("stats.upcomingCaption")}
            href={"#flights" as never}
          />
          <Instrument
            label={th("stats.jobs")}
            value={openJobs.length}
            caption={th("stats.jobsCaption")}
            href={"#maintenance" as never}
          />
        </InstrumentStrip>

        <Card id="owners" aria-labelledby="owners-title" className="scroll-mt-28">
          <CardHeader id="owners-title" title={th("sections.owners")} description={th("ownersBody")} />
          {assignedBp !== 10_000 ? (
            <p className="bg-warning/10 text-warning mb-4 flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              {t("assignedWarning", { percent: pct(assignedBp) })}
            </p>
          ) : null}
          {active.length === 0 ? (
            <p className="text-muted text-sm">{t("noShares")}</p>
          ) : (
            <ul className="divide-border border-border divide-y border-y">
              {active.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5">
                  <div className="order-1 flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={s.ownerName} image={s.ownerImage} className="size-10 text-xs" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/admin/owners/${s.ownerId}`} className="block truncate font-medium hover:underline">
                        {s.ownerName}
                      </Link>
                      <p className="text-muted truncate text-[13px]">
                        {[
                          s.annualHoursMinutes
                            ? t("perYear", { hours: formatHours(s.annualHoursMinutes, viewer.locale) })
                            : t("since", { date: day(s.startsOn) }),
                          s.logins > 0 || !can(viewer, "owners:invite") ? th("logins", { count: s.logins }) : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>
                  <span className="tabular order-2 w-16 shrink-0 text-right text-xl font-normal tracking-[-0.01em] sm:order-3">
                    {pct(s.percentageBp)}
                  </span>
                  <div className="order-3 flex basis-full flex-wrap items-center gap-1.5 has-[form]:basis-full sm:order-2 sm:basis-auto sm:justify-end">
                    {s.logins === 0 && can(viewer, "owners:invite") ? (
                      <Button asChild size="sm" variant="secondary">
                        <Link href={`/admin/invitations?owner=${s.ownerId}`}>
                          <MailPlus aria-hidden />
                          {th("invite")}
                        </Link>
                      </Button>
                    ) : null}
                    {seesMoney ? (
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/admin/budgets?share=${s.id}`}>
                          <BarChart3 aria-hidden />
                          {th("budget")}
                        </Link>
                      </Button>
                    ) : null}
                    {canWrite ? (
                      <span className="has-[form]:basis-full">
                        <EndShareForm action={endShareAction.bind(null, plane.id, s.id)} ownerName={s.ownerName} />
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {past.length > 0 ? (
            <details className="group mt-4">
              <summary className="text-muted hover:text-text inline-flex cursor-pointer list-none items-center gap-1 text-[13px] font-medium [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
                {t("pastOwners", { count: past.length })}
              </summary>
              <ul className="mt-2 flex flex-col gap-1 pl-5 text-[13px]">
                {past.map((s) => (
                  <li key={s.id} className="text-muted">
                    {s.ownerName} · {pct(s.percentageBp)} · {day(s.startsOn)} – {day(s.endsOn!)}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {canWrite ? (
            <details className="group border-border mt-4 rounded-lg border">
              <summary className="hover:bg-surface-sunken flex cursor-pointer list-none items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                <Plus className="text-muted size-4 transition-transform group-open:rotate-45" aria-hidden />
                {t("addShareTitle")}
              </summary>
              <div className="border-border border-t p-4 sm:p-5">
                <AddShareForm
                  action={addShareAction.bind(null, plane.id)}
                  owners={owners
                    .filter((o) => !active.some((s) => s.ownerId === o.id))
                    .map(({ id, legalName }) => ({ id, legalName }))}
                  remainingPercent={(10_000 - assignedBp) / 100}
                />
              </div>
            </details>
          ) : null}
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card id="company" aria-labelledby="company-title" className="scroll-mt-28">
            <CardHeader id="company-title" title={th("sections.company")} description={th("companyBody")} />
            {company ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="bg-surface-muted text-muted flex size-10 shrink-0 items-center justify-center rounded-full">
                    <Building2 className="size-[18px]" strokeWidth={1.75} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/admin/holding-companies/${company.company.id}`}
                      className="font-medium hover:underline"
                    >
                      {company.company.legalName}
                    </Link>
                    <p className="text-muted text-[13px]">
                      {[
                        company.company.registrationNumber ? `NEQ ${company.company.registrationNumber}` : null,
                        company.company.gstNumber || company.company.qstNumber
                          ? th("taxesRegistered")
                          : th("taxesNotRegistered"),
                        th("managers", { count: managers.length }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {company.aircraft.length > 1 ? (
                      <p className="text-muted mt-1 text-[13px]">
                        {th("alsoOwns", {
                          list: company.aircraft
                            .filter((a) => a.id !== plane.id)
                            .map((a) => a.registration)
                            .join(", "),
                        })}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  {seesMoney ? (
                    <Button asChild size="sm" variant="secondary">
                      <Link href={`/admin/holding-companies/${company.company.id}/results`}>{th("results")}</Link>
                    </Button>
                  ) : null}
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/admin/holding-companies/${company.company.id}#billing`}>
                      {th("companyPage")}
                      <ChevronRight aria-hidden />
                    </Link>
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-muted text-sm">
                {t("noHoldingCompany")}
                {canWrite ? (
                  <>
                    {" "}
                    <Link
                      href={`/admin/aircraft/${plane.id}/edit`}
                      className="text-accent underline-offset-4 hover:underline"
                    >
                      {th("chooseCompany")}
                    </Link>
                  </>
                ) : null}
              </p>
            )}
          </Card>

          <Card id="maintenance" aria-labelledby="maintenance-title" className="scroll-mt-28">
            <CardHeader
              id="maintenance-title"
              title={th("sections.maintenance")}
              actions={
                <Button asChild size="sm" variant="ghost" className="text-muted hover:text-text -mr-2">
                  <Link href="/admin/maintenance">
                    {th("allMaintenance")}
                    <ChevronRight aria-hidden />
                  </Link>
                </Button>
              }
            />
            {openJobs.length === 0 ? (
              <p className="text-muted text-sm">{th("noJobs")}</p>
            ) : (
              <ul className="divide-border -my-2.5 divide-y">
                {openJobs.map((j) => (
                  <li key={j.id} className="flex items-center gap-3 py-2.5">
                    <span className="bg-surface-muted text-muted flex size-8 shrink-0 items-center justify-center rounded-full">
                      <Wrench className="size-4" strokeWidth={1.75} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{j.title}</span>
                      <span className="text-muted block truncate text-[13px] first-letter:uppercase">
                        {[
                          j.startsAt ? when(j.startsAt) : null,
                          j.dueOn ? tm("dueOnDate", { date: day(j.dueOn) }) : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <Badge tone={JOB_TONE[j.status]}>{tm(`statuses.${j.status}`)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {seesMoney ? (
            <Card id="rate" aria-labelledby="rate-title" className="scroll-mt-28">
              <CardHeader id="rate-title" title={th("sections.rate")} description={tr("body")} />
              {current ? (
                <>
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <Money
                      cents={hourlyTotal(current)}
                      locale={viewer.locale}
                      className="text-[28px] leading-9 tracking-[-0.01em]"
                    />
                    <span className="text-muted text-[13px]">
                      {tr("perHour")} · {tr("since", { date: day(current.effectiveFrom) })}
                    </span>
                  </p>
                  <dl className="divide-border mt-4 divide-y text-sm">
                    {RATE_PARTS.map((p) => (
                      <div key={p} className="flex justify-between gap-4 py-2.5">
                        <dt className="text-muted">{tr(`parts.${p}`)}</dt>
                        <dd className="tabular">{cad(perHour(current, p))}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <p className="text-muted text-sm">{tr("none")}</p>
              )}
              {upcomingRates.length ? (
                <p className="text-muted mt-4 text-[13px]">
                  {upcomingRates
                    .map((r) => tr("upcoming", { date: day(r.effectiveFrom), total: cad(hourlyTotal(r)) }))
                    .join(" · ")}
                </p>
              ) : null}
              {canSetRate ? (
                <Disclosure title={tr("setTitle")}>
                  <RateForm
                    action={setRateAction.bind(null, plane.id)}
                    today={todayLocal}
                    defaults={
                      current ? Object.fromEntries(RATE_PARTS.map((p) => [p, dollars(perHour(current, p))])) : {}
                    }
                  />
                </Disclosure>
              ) : null}
            </Card>
          ) : null}

          {seesMoney && reserves ? (
            <Card id="reserves" aria-labelledby="reserves-title" className="scroll-mt-28">
              <CardHeader id="reserves-title" title={tres("title")} description={tres("body")} />
              <ReserveBars components={reserves.components} locale={viewer.locale} />
              {reserves.history.length ? (
                <Disclosure title={tres("movements")} quiet>
                  <ul className="divide-border divide-y text-sm">
                    {reserves.history.map((h) => (
                      <li key={h.id} className="flex justify-between gap-4 py-2">
                        <span className="text-muted min-w-0">
                          {day(h.occurredOn)} · {tres(`components.${h.component}`)} · {h.note}
                        </span>
                        <span className="tabular shrink-0">{cad(h.amountCents)}</span>
                      </li>
                    ))}
                  </ul>
                </Disclosure>
              ) : null}
              {canSetRate ? (
                <>
                  <Disclosure title={tres("payTitle")}>
                    <ReserveWorkForm action={payFromReserveAction.bind(null, plane.id)} today={todayLocal} />
                  </Disclosure>
                  <Disclosure title={tres("targetTitle")}>
                    <ReserveTargetForm action={setReserveTargetAction.bind(null, plane.id)} />
                  </Disclosure>
                </>
              ) : null}
            </Card>
          ) : null}

          {[
            { key: "upcoming", list: upcomingFlights },
            { key: "recent", list: recentFlights },
          ].map(({ key, list }) => (
            <Card
              key={key}
              id={key === "upcoming" ? "flights" : undefined}
              aria-labelledby={`flights-${key}`}
              className="scroll-mt-28"
            >
              <CardHeader id={`flights-${key}`} title={th(`flights.${key}`)} />
              {list.length === 0 ? (
                <p className="text-muted text-sm">{th(`flights.${key}Empty`)}</p>
              ) : (
                <ul className="-my-1">
                  {list.map((f) => (
                    <li key={f.id}>
                      <Link href={`/admin/flights/${f.id}`} className={rowLink}>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">
                            {f.fromAirport} <span className="text-muted">→</span> {f.toAirport}
                          </span>
                          <span className="text-muted block truncate text-[13px] first-letter:uppercase">
                            {when(f.departsAt)} · {f.ownerName ?? tf("noShare")}
                          </span>
                        </span>
                        <Badge tone={FLIGHT_STATUS_TONE[flightDisplayStatus(f, now)]}>
                          {tf(`statuses.${flightDisplayStatus(f, now)}`)}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>

        <Card id="availability" aria-labelledby="availability-title" className="scroll-mt-28">
          <CardHeader id="availability-title" title={th("sections.availability")} />
          <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_300px]">
            <AvailabilityCalendar
              staff
              month={month}
              periods={periods}
              hrefFor={(m) => `/admin/aircraft/${plane.id}?month=${m}#availability`}
              periodAction={(p) =>
                canOperate && p.blockId ? (
                  <RemoveBlockButton action={removeBlockAction.bind(null, plane.id, p.blockId)} />
                ) : null
              }
            />
            {canOperate ? (
              <div className="border-border border-t pt-6 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-8">
                <h3 className="text-[15px] font-medium">{ta("blockTitle")}</h3>
                <p className="text-muted mt-0.5 mb-4 text-[13px] leading-relaxed">{ta("blockBody")}</p>
                <AddBlockForm action={addBlockAction.bind(null, plane.id)} />
              </div>
            ) : null}
          </div>
        </Card>

        <Card id="history" aria-labelledby="history-title" className="scroll-mt-28">
          <CardHeader id="history-title" title={th("sections.history")} />
          <History entries={history} />
        </Card>
      </div>
    </>
  );
}

/** A form folded under a quiet title inside a card, opened when needed. */
function Disclosure({ title, quiet = false, children }: { title: string; quiet?: boolean; children: ReactNode }) {
  return (
    <details className="group border-border mt-5 border-t pt-4">
      <summary
        className={cn(
          "flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden",
          quiet ? "text-muted hover:text-text" : "text-text",
        )}
      >
        <ChevronRight className="text-muted size-4 transition-transform group-open:rotate-90" aria-hidden />
        {title}
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}
