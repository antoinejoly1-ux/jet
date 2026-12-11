import { CalendarDays, Plane, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours } from "@/lib/format";
import { listOwnerAircraft } from "@/lib/services/availability";
import { getAircraftLive } from "@/lib/services/tracking";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { airport } from "@/lib/airports";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("aircraft") };
}

const STATUS_TONE = { available: "success", flying: "success", maintenance: "warning", inactive: "neutral" } as const;
const JOB_TONE = {
  planned: "accent",
  in_progress: "warning",
  review: "warning",
  done: "success",
  cancelled: "neutral",
} as const;

export default async function OwnerAircraftPage() {
  const viewer = await requireAccess();
  const t = await getTranslations("ownerAircraft");
  const th = await getTranslations("home");
  const tm = await getTranslations("maintenance");
  const format = await getFormatter();
  const locale = await getLocale();
  const fleet = await listOwnerAircraft(db, viewer);
  // The badge says what Home says: in the air when tracking shows it flying, whatever the planned status.
  const lives = (
    await Promise.all(fleet.map((a) => getAircraftLive(db, viewer, a.id, { ownerView: true }).catch(() => null)))
  ).filter((l) => l != null);
  const airborne = new Set(lives.filter((l) => l.state === "in_flight").map((l) => l.aircraftId));
  const photoOf = (id: string) => lives.find((l) => l.aircraftId === id)?.photoUrl ?? null;
  const statusOf = (a: (typeof fleet)[number]) => (airborne.has(a.id) ? "flying" : a.status);
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });
  const dt = (d: Date) => format.dateTime(d, { day: "numeric", month: "short", year: "numeric" });

  if (fleet.length === 0)
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={Plane} title={th("noShareTitle")} body={th("noShareBody")} />
      </>
    );

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="flex flex-col gap-8">
        {fleet.map((a) => {
          const base = a.homeBase ? airport(a.homeBase) : null;
          const photo = photoOf(a.id);
          return (
            <section key={a.shareId} aria-labelledby={`plane-${a.shareId}`} className="flex flex-col gap-6">
              {/* The aircraft as an account (Mercury): its card, its key figures, its particulars. */}
              <Card className="animate-rise p-0 sm:p-0">
                <div className="flex flex-wrap items-center gap-4 p-5 sm:gap-5 sm:p-6">
                  <span className="bg-surface-muted border-border relative size-14 shrink-0 overflow-hidden rounded-xl border">
                    <Image
                      src={photo ?? aircraftPhoto(a.model)}
                      unoptimized={Boolean(photo)}
                      alt=""
                      fill
                      sizes="56px"
                      className="object-cover"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 id={`plane-${a.shareId}`} className="text-xl leading-7 font-normal tracking-[-0.01em]">
                        {a.registration}
                      </h2>
                      <Badge tone={STATUS_TONE[statusOf(a)]}>{th(`status.${statusOf(a)}`)}</Badge>
                    </div>
                    <p className="text-muted text-sm">{a.model}</p>
                  </div>
                  <Button asChild size="sm" variant="outline" className="w-full sm:w-auto">
                    <Link href={`/availability?aircraft=${a.id}`}>
                      <CalendarDays aria-hidden />
                      {t("seeAvailability")}
                    </Link>
                  </Button>
                </div>

                <dl className="border-border grid grid-cols-2 border-t lg:grid-cols-4">
                  <Figure label={t("yourShare")}>
                    {format.number(a.percentageBp / 10000, { style: "percent", maximumFractionDigits: 2 })}
                  </Figure>
                  <Figure label={t("annualHours")}>
                    {a.annualHoursMinutes ? formatHours(a.annualHoursMinutes, locale) : "—"}
                  </Figure>
                  <Figure label={t("homeBase")} caption={base?.city ?? undefined}>
                    {a.homeBase ?? "—"}
                  </Figure>
                  <Figure label={t("since")}>{day(a.startsOn)}</Figure>
                </dl>

                <dl className="border-border bg-sidebar grid grid-cols-1 gap-x-8 rounded-b-xl border-t px-5 py-2 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
                  {a.holdingCompanyName ? <Detail label={t("ownedBy")}>{a.holdingCompanyName}</Detail> : null}
                  {a.serialNumber ? (
                    <Detail label={t("serialNumber")}>
                      <span className="tabular">{a.serialNumber}</span>
                    </Detail>
                  ) : null}
                </dl>
              </Card>

              <Card>
                <CardHeader title={t("maintenance")} description={t("maintenanceBody")} />
                {a.maintenance.length === 0 ? (
                  <p className="text-muted text-sm">{t("noMaintenance")}</p>
                ) : (
                  <ul className="divide-border -mb-2 divide-y">
                    {a.maintenance.map((m) => (
                      <li key={m.id} className="flex items-center gap-3.5 py-3">
                        <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                          <Wrench className="size-4" strokeWidth={1.75} aria-hidden />
                        </span>
                        <p className="min-w-0 flex-1 text-sm font-medium">
                          {m.endsAt
                            ? t("window", { from: dt(m.startsAt), to: dt(m.endsAt) })
                            : t("windowOpen", { from: dt(m.startsAt) })}
                        </p>
                        <Badge tone={JOB_TONE[m.status]}>{tm(`statuses.${m.status}`)}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>
          );
        })}
      </div>
    </>
  );
}

/** A key figure in the aircraft's card: label, the value set large, an optional line. */
function Figure({ label, caption, children }: { label: string; caption?: string; children: ReactNode }) {
  return (
    <div className="border-border min-w-0 border-b px-5 py-4 odd:border-r sm:px-6 lg:border-r lg:border-b-0 lg:last:border-r-0 [&:nth-last-child(-n+2)]:border-b-0">
      <dt className="text-muted text-[13px]">{label}</dt>
      <dd className="tabular mt-1 truncate text-[22px] leading-8 font-normal tracking-[-0.01em]">{children}</dd>
      {caption ? <dd className="text-muted truncate text-[13px]">{caption}</dd> : null}
    </div>
  );
}

/** One particular of the aircraft: label above, value under. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 py-2.5">
      <dt className="text-muted text-[13px]">{label}</dt>
      <dd className="mt-0.5 truncate font-medium">{children}</dd>
    </div>
  );
}
