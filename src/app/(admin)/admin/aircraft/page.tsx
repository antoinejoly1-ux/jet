import { AlertTriangle, Plane, Plus } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { DataList, DataRow } from "@/components/admin/page-parts";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { PageHeader } from "@/components/ui/page-header";
import { aircraftPhotoUrl } from "@/lib/aircraft-photo-url";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getFleetLive } from "@/lib/services/tracking";
import { listFleetCards } from "@/lib/services/aircraft";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("aircraft") };
}

const STATUS_TONE = { available: "success", flying: "accent", maintenance: "warning", inactive: "neutral" } as const;

/**
 * « Appareils »: the fleet in figures, then each aircraft as a row with its
 * thumbnail, the company that owns it, its owners' faces and its status.
 * Everything about an aircraft opens from here.
 */
export default async function AircraftListPage() {
  const viewer = await requireStaff();
  const t = await getTranslations("aircraft");
  const format = await getFormatter();
  const [cards, live] = await Promise.all([listFleetCards(db, viewer), getFleetLive(db, viewer)]);
  // The stored status says what the aircraft is for; whether it is airborne right now comes from
  // tracking, as on the dashboard, so both pages agree.
  const airborne = new Set(live.filter((a) => a.state === "in_flight").map((a) => a.aircraftId));
  const rows = cards.map((a) =>
    a.status === "available" && airborne.has(a.id) ? { ...a, status: "flying" as const } : a,
  );

  const count = (status: (typeof rows)[number]["status"]) => rows.filter((a) => a.status === status).length;
  const incomplete = rows.filter((a) => a.assignedBp !== 10_000).length;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          can(viewer, "fleet:write") ? (
            <Button asChild size="sm">
              <Link href="/admin/aircraft/new">
                <Plus aria-hidden />
                {t("new")}
              </Link>
            </Button>
          ) : null
        }
      />
      {rows.length === 0 ? (
        <EmptyState icon={Plane} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <div className="flex flex-col gap-6 sm:gap-8">
          <InstrumentStrip>
            <Instrument
              label={t("stats.fleet")}
              value={rows.length}
              caption={t("stats.toComplete", { count: incomplete })}
            />
            <Instrument label={t("stats.available")} value={count("available")} />
            <Instrument label={t("stats.flying")} value={count("flying")} />
            <Instrument label={t("stats.maintenance")} value={count("maintenance")} href="/admin/maintenance" />
          </InstrumentStrip>

          <DataList
            label={t("listLabel")}
            columns="minmax(0,1.6fr) minmax(0,1.2fr) minmax(0,1fr) 9rem"
            head={[
              { label: t("columns.aircraft") },
              { label: t("columns.company") },
              { label: t("columns.owners") },
              { label: t("columns.status"), className: "text-right" },
            ]}
          >
            {rows.map((a) => (
              <DataRow key={a.id} className="md:min-h-[64px]">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="bg-surface-muted border-border relative size-10 shrink-0 overflow-hidden rounded-lg border">
                    <Image
                      src={aircraftPhotoUrl(a.id, a.photoFileId) ?? aircraftPhoto(a.model)}
                      // An uploaded photo sits behind sign-in: the browser fetches it, not the optimiser.
                      unoptimized={Boolean(a.photoFileId)}
                      alt=""
                      fill
                      sizes="40px"
                      className="object-cover"
                    />
                  </span>
                  <span className="min-w-0">
                    <Link href={`/admin/aircraft/${a.id}`} className="block font-medium after:absolute after:inset-0">
                      {a.registration}
                    </Link>
                    <span className="text-muted block truncate text-[13px]">{a.model}</span>
                  </span>
                </div>
                <div className="order-last min-w-0 basis-full pl-[52px] md:order-none md:basis-auto md:pl-0">
                  <p className="text-muted md:text-text truncate text-[13px] md:text-sm">
                    {a.holdingCompanyName ?? <span className="text-faint">{t("noHoldingCompany")}</span>}
                  </p>
                  {a.assignedBp !== 10_000 ? (
                    <p className="text-warning mt-0.5 flex items-center gap-1 text-xs font-medium">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                      {t("assignedWarning", {
                        percent: format.number(a.assignedBp / 10000, { style: "percent", maximumFractionDigits: 2 }),
                      })}
                    </p>
                  ) : null}
                </div>
                <div className="hidden md:block">
                  {a.holders.length ? (
                    <AvatarStack
                      label={t("owners")}
                      people={a.holders.map((h) => ({ id: h.ownerId, name: h.name, image: h.image }))}
                    />
                  ) : (
                    <span className="text-faint text-sm">—</span>
                  )}
                </div>
                <div className="shrink-0 md:text-right">
                  <Badge tone={STATUS_TONE[a.status]}>{t(`statuses.${a.status}`)}</Badge>
                </div>
              </DataRow>
            ))}
          </DataList>
        </div>
      )}
    </>
  );
}
