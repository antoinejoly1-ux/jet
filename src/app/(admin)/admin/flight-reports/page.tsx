import { FlapRoute } from "@/components/flights/route-codes";
import { ChevronRight, ClipboardCheck, PlaneLanding } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { aircraftPhotoUrl } from "@/lib/aircraft-photo-url";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { getFormatter, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPills } from "@/components/ui/filter-pills";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { Person } from "@/components/ui/person";
import { Table, TableCard, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours, formatMoney } from "@/lib/format";
import { listToInvoice } from "@/lib/services/billing";
import { listReportsForReview, listUnreportedFlights } from "@/lib/services/flight-reports";
import { OPERATOR_TIME_ZONE } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("flightReports") };
}

const VIEWS = ["all", "waiting", "unreported", "toInvoice", "decided"] as const;
type View = (typeof VIEWS)[number];

/** A flight without its report for this long is late: the pilot should be chased. */
const LATE_AFTER_DAYS = 3;

/** A link that covers its whole table row, so the row is one click target. */
const rowLink = "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none";

/** Flight reports from the pilots: figures first, then those to check, to invoice, and the latest decided. */
export default async function FlightReportsPage({ searchParams }: PageProps<"/admin/flight-reports">) {
  const viewer = await requireStaff();
  const t = await getTranslations("flightReports");
  if (!can(viewer, "finance:read"))
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={ClipboardCheck} title={t("noAccessTitle")} body={t("noAccessBody")} />
      </>
    );
  const { show } = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(String(show)) ? (show as View) : "all";
  const format = await getFormatter();
  const [{ waiting, decided }, toInvoice, unreported] = await Promise.all([
    listReportsForReview(db, viewer),
    listToInvoice(db, viewer),
    listUnreportedFlights(db, viewer),
  ]);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: OPERATOR_TIME_ZONE });
  const locale = viewer.locale;
  const waitingMinutes = waiting.reduce((s, r) => s + r.flightMinutes, 0);
  const waitingCad = waiting.reduce((s, r) => s + r.expensesCents, 0);
  const waitingUsd = waiting.reduce((s, r) => s + r.usdCents, 0);
  const waitingReceipts = waiting.reduce((s, r) => s + r.expenseCount, 0);
  const oldest = waiting[0];

  type Report = (typeof waiting)[number];
  const reportTable = (rows: Report[]) => (
    <Table>
      <THead>
        <tr>
          <TH>{t("cols.flight")}</TH>
          <TH className="hidden md:table-cell">{t("cols.pilot")}</TH>
          <TH className="hidden xl:table-cell">{t("cols.owner")}</TH>
          <TH numeric className="hidden sm:table-cell">
            {t("cols.time")}
          </TH>
          <TH numeric>{t("cols.expenses")}</TH>
          <TH className="hidden sm:table-cell">{t("cols.status")}</TH>
          <TH className="hidden w-10 sm:table-cell">
            <span className="sr-only">{t("cols.open")}</span>
          </TH>
        </tr>
      </THead>
      <tbody>
        {rows.map((r) => (
          <TR key={r.id} className="relative cursor-pointer">
            <TD className="py-3">
              <div className="flex items-center gap-3.5">
                <span className="bg-surface-muted relative h-11 w-16 shrink-0 overflow-hidden rounded-md">
                  <Image
                    src={aircraftPhotoUrl(r.aircraftId, r.photoFileId) ?? aircraftPhoto(r.model)}
                    unoptimized={Boolean(r.photoFileId)}
                    alt=""
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                </span>
                <div className="min-w-0">
                  <Link href={`/admin/flight-reports/${r.id}`} className={`font-medium ${rowLink}`}>
                    <span className="sr-only">{r.registration} · </span>
                    <FlapRoute
                      from={r.fromAirport}
                      to={r.toAirport}
                      tone={r.status === "submitted" ? "ink" : "plain"}
                    />
                  </Link>
                  <p className="text-muted mt-0.5 text-[13px]">
                    {r.registration} · {when(r.departsAt)}
                    <span className="md:hidden"> · {r.pilotName ?? t("unknownPilot")}</span>
                    <span className="sm:hidden"> · {formatHours(r.flightMinutes, locale)}</span>
                  </p>
                </div>
              </div>
            </TD>
            <TD className="text-muted hidden md:table-cell">
              {r.pilotName ? <Person name={r.pilotName} image={r.pilotImage} /> : t("unknownPilot")}
            </TD>
            <TD className="text-muted hidden max-w-56 truncate xl:table-cell">{r.ownerName ?? t("noOwner")}</TD>
            <TD numeric className="hidden sm:table-cell">
              {formatHours(r.flightMinutes, locale)}
            </TD>
            <TD numeric className="py-3">
              {r.expenseCount ? (
                <>
                  <span className="font-medium">{formatMoney(r.expensesCents, "CAD", locale)}</span>
                  <p className="text-muted text-xs">
                    {r.usdCents ? `+ ${formatMoney(r.usdCents, "USD", locale)} · ` : ""}
                    {t("receipts", { count: r.expenseCount })}
                  </p>
                </>
              ) : (
                <span className="text-faint">{t("noExpenses")}</span>
              )}
              <span className="mt-1 block sm:hidden">
                <StatusBadge kind="report" status={r.status} />
              </span>
            </TD>
            <TD className="hidden sm:table-cell">
              <StatusBadge kind="report" status={r.status} />
            </TD>
            <TD className="hidden sm:table-cell">
              <ChevronRight className="text-faint size-4" aria-hidden />
            </TD>
          </TR>
        ))}
      </tbody>
    </Table>
  );

  const section = (id: string, title: string, count: number, children: React.ReactNode) => (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="flex items-baseline gap-2 text-[15px] font-medium">
        {title}
        <span className="text-faint tabular text-[13px] font-normal">{count}</span>
      </h2>
      {children}
    </section>
  );

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />

      <InstrumentStrip className="mb-8">
        <Instrument
          label={t("stats.waiting")}
          value={waiting.length}
          caption={oldest ? t("stats.oldest", { date: when(oldest.departsAt) }) : t("stats.nothingWaiting")}
        />
        <Instrument
          label={t("stats.hours")}
          value={formatHours(waitingMinutes, locale)}
          caption={t("stats.hoursCaption", { count: waiting.length })}
        />
        <Instrument
          label={t("stats.expenses")}
          value={<Money cents={waitingCad} locale={locale} />}
          caption={
            waitingUsd ? `+ ${formatMoney(waitingUsd, "USD", locale)}` : t("receipts", { count: waitingReceipts })
          }
        />
        <Instrument label={t("stats.toInvoice")} value={toInvoice.length} caption={t("stats.toInvoiceCaption")} />
      </InstrumentStrip>

      <FilterPills
        label={t("filters")}
        className="mb-6"
        items={VIEWS.map((v) => ({
          href: v === "all" ? "/admin/flight-reports" : `/admin/flight-reports?show=${v}`,
          label: t(`views.${v}`),
          count:
            v === "waiting"
              ? waiting.length
              : v === "unreported"
                ? unreported.length
                : v === "toInvoice"
                  ? toInvoice.length
                  : v === "decided"
                    ? decided.length
                    : undefined,
          active: view === v,
        }))}
      />

      <div className="flex flex-col gap-10">
        {view === "all" || view === "waiting"
          ? section(
              "waiting",
              t("views.waiting"),
              waiting.length,
              <>
                {waiting.length === 0 ? (
                  <EmptyState icon={ClipboardCheck} title={t("emptyTitle")} body={t("emptyBody")} />
                ) : (
                  <TableCard>{reportTable(waiting)}</TableCard>
                )}
              </>,
            )
          : null}

        {(view === "all" && unreported.length) || view === "unreported"
          ? section(
              "unreported",
              t("views.unreported"),
              unreported.length,
              <>
                <p className="text-muted -mt-1 max-w-2xl text-sm leading-relaxed">{t("unreportedBody")}</p>
                {unreported.length === 0 ? (
                  <EmptyState icon={PlaneLanding} title={t("noneUnreportedTitle")} body={t("noneUnreportedBody")} />
                ) : (
                  <TableCard>
                    <Table>
                      <THead>
                        <tr>
                          <TH>{t("cols.flight")}</TH>
                          <TH className="hidden md:table-cell">{t("cols.owner")}</TH>
                          <TH numeric>{t("cols.waiting")}</TH>
                          <TH className="hidden w-10 sm:table-cell">
                            <span className="sr-only">{t("cols.open")}</span>
                          </TH>
                        </tr>
                      </THead>
                      <tbody>
                        {unreported.map((f) => (
                          <TR key={f.id} className="relative cursor-pointer">
                            <TD className="py-3">
                              <div className="flex items-center gap-3.5">
                                <span className="bg-surface-muted relative h-11 w-16 shrink-0 overflow-hidden rounded-md">
                                  <Image
                                    src={aircraftPhotoUrl(f.aircraftId, f.photoFileId) ?? aircraftPhoto(f.model)}
                                    unoptimized={Boolean(f.photoFileId)}
                                    alt=""
                                    fill
                                    sizes="64px"
                                    className="object-cover"
                                  />
                                </span>
                                <div className="min-w-0">
                                  <Link href={`/admin/flights/${f.id}`} className={`font-medium ${rowLink}`}>
                                    <span className="sr-only">{f.registration} · </span>
                                    <FlapRoute from={f.fromAirport} to={f.toAirport} tone="lime" />
                                  </Link>
                                  <p className="text-muted mt-0.5 text-[13px]">
                                    {f.registration} · {when(f.departsAt)}
                                    <span className="md:hidden"> · {f.ownerName ?? t("noOwner")}</span>
                                  </p>
                                </div>
                              </div>
                            </TD>
                            <TD className="text-muted hidden max-w-56 truncate md:table-cell">
                              {f.ownerName ?? t("noOwner")}
                            </TD>
                            <TD numeric className="whitespace-nowrap">
                              {f.daysWaiting >= LATE_AFTER_DAYS ? (
                                <Badge tone="warning">{t("daysWaiting", { count: f.daysWaiting })}</Badge>
                              ) : (
                                <span className="text-muted text-[13px]">
                                  {t("daysWaiting", { count: f.daysWaiting })}
                                </span>
                              )}
                            </TD>
                            <TD className="hidden sm:table-cell">
                              <ChevronRight className="text-faint size-4" aria-hidden />
                            </TD>
                          </TR>
                        ))}
                      </tbody>
                    </Table>
                  </TableCard>
                )}
              </>,
            )
          : null}

        {(view === "all" && toInvoice.length) || view === "toInvoice"
          ? section(
              "to-invoice",
              t("views.toInvoice"),
              toInvoice.length,
              <>
                {toInvoice.length === 0 ? (
                  <EmptyState icon={ClipboardCheck} title={t("noneToInvoiceTitle")} body={t("noneToInvoiceBody")} />
                ) : (
                  <TableCard>
                    <Table>
                      <THead>
                        <tr>
                          <TH>{t("cols.flight")}</TH>
                          <TH className="hidden md:table-cell">{t("cols.owner")}</TH>
                          <TH className="hidden lg:table-cell">{t("cols.company")}</TH>
                          <TH numeric className="hidden sm:table-cell">
                            {t("cols.time")}
                          </TH>
                          <TH numeric>
                            <span className="sr-only">{t("cols.open")}</span>
                          </TH>
                        </tr>
                      </THead>
                      <tbody>
                        {toInvoice.map((r) => (
                          <TR key={r.id} className="relative cursor-pointer">
                            <TD className="py-3">
                              <Link href={`/admin/flight-reports/${r.id}`} className={`font-medium ${rowLink}`}>
                                {r.registration} · {r.fromAirport} → {r.toAirport}
                              </Link>
                              <p className="text-muted mt-0.5 text-[13px]">
                                {when(r.departsAt)}
                                <span className="md:hidden"> · {r.ownerName ?? t("noOwner")}</span>
                              </p>
                            </TD>
                            <TD className="text-muted hidden max-w-56 truncate md:table-cell">
                              {r.ownerName ?? t("noOwner")}
                            </TD>
                            <TD className="text-muted hidden max-w-56 truncate lg:table-cell">
                              {r.companyName ?? t("noCompanyShort")}
                            </TD>
                            <TD numeric className="hidden sm:table-cell">
                              {formatHours(r.flightMinutes, locale)}
                            </TD>
                            <TD numeric>
                              <span className="text-accent inline-flex items-center gap-0.5 text-[13px] font-medium">
                                {t("toInvoiceCta")}
                                <ChevronRight className="size-4" aria-hidden />
                              </span>
                            </TD>
                          </TR>
                        ))}
                      </tbody>
                    </Table>
                  </TableCard>
                )}
              </>,
            )
          : null}

        {(view === "all" && decided.length) || view === "decided"
          ? section(
              "decided",
              t("decided"),
              decided.length,
              <>
                {decided.length === 0 ? (
                  <EmptyState icon={ClipboardCheck} title={t("noneDecidedTitle")} body={t("noneDecidedBody")} />
                ) : (
                  <TableCard>{reportTable(decided)}</TableCard>
                )}
              </>,
            )
          : null}
      </div>
    </>
  );
}
