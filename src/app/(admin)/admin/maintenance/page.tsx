import { CalendarDays, ChevronRight, Wrench } from "lucide-react";
import type { Metadata, Route } from "next";
import Image from "next/image";
import { getFormatter, getTranslations } from "next-intl/server";
import { flightFormOptions } from "@/components/admin/flight-options";
import { MaintenanceBoard, type BoardItem } from "@/components/admin/maintenance-board";
import type { JobInfo } from "@/components/admin/maintenance-job";
import { PlanMaintenanceSheet } from "@/components/admin/plan-maintenance-sheet";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { aircraftPhotoUrl } from "@/lib/aircraft-photo-url";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listMaintenance, reviewSignOff } from "@/lib/services/maintenance";
import { zonedDay } from "@/lib/time";
import { deleteMaintenanceAction, setMaintenanceStatusAction, undoMaintenanceStatusAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("maintenance") };
}

const COLUMNS = ["planned", "in_progress", "review", "done"] as const;

/**
 * Maintenance as a board: Prévue · En cours · En vérification · Terminée.
 * Each card moves on with one button, or by dragging it to the next column
 * (MaintenanceBoard); Done only from review, approved by a second person.
 * Cancelled jobs sit below. Jobs synced from CAMP carry its badge.
 */
export default async function AdminMaintenancePage() {
  const viewer = await requireStaff();
  const t = await getTranslations("maintenance");
  const format = await getFormatter();
  const { open, closed } = await listMaintenance(db, viewer);
  const signOff = await reviewSignOff(
    db,
    viewer,
    [...open, ...closed].filter((r) => r.status === "review" || r.status === "done").map((r) => r.id),
  );
  const canWrite = can(viewer, "operations:write");
  const approvalWaiting = open.some((r) => r.status === "review" && signOff.get(r.id)?.canApprove);
  // The aircraft « Plan maintenance » offers, for the sheet that opens over the board.
  const planOptions = canWrite ? (await flightFormOptions(viewer)).aircraft : [];
  // Days only on the board: « Dec 26 – 29 ». The sheet spells them out: « December 26 – 29, 2026 ».
  const short = (d: Date) => format.dateTime(d, { month: "short", day: "numeric" });
  const isoDay = (iso: string) => new Date(`${iso}T12:00:00`);
  type Row = (typeof open)[number];
  const span = (r: Row, style: "short" | "long") => {
    const opts =
      style === "short"
        ? ({ month: "short", day: "numeric" } as const)
        : ({ month: "long", day: "numeric", year: "numeric" } as const);
    const one = (d: Date) => format.dateTime(d, opts);
    if (r.status === "done") return r.endsAt ? t("doneOn", { date: one(r.endsAt) }) : null;
    if (r.startsAt && r.endsAt)
      return zonedDay(r.startsAt) === zonedDay(r.endsAt)
        ? one(r.startsAt)
        : format.dateTimeRange(r.startsAt, r.endsAt, opts);
    if (r.startsAt)
      return r.status === "planned" ? t("from", { date: one(r.startsAt) }) : t("startedOn", { date: one(r.startsAt) });
    return null;
  };
  /** What the card shows: the window in days, or the deadline when there's no window yet. */
  const when = (r: Row) =>
    span(r, "short") ?? (r.dueOn ? t("dueOnDate", { date: short(isoDay(r.dueOn)) }) : t("notScheduled"));
  const all = [...open, ...closed];
  const byColumn = (c: (typeof COLUMNS)[number]) => all.filter((r) => r.status === c).slice(0, c === "done" ? 30 : 100);
  const cancelled = closed.filter((r) => r.status === "cancelled");
  const typeLabel = (r: Row) => (t.has(`types.${r.type}`) ? t(`types.${r.type}`) : r.type);
  const photoOf = (r: Row) => aircraftPhotoUrl(r.aircraftId, r.photoFileId) ?? aircraftPhoto(r.model);
  const info = (r: Row): JobInfo => {
    const so = signOff.get(r.id);
    return {
      registration: r.registration,
      model: r.model,
      photo: photoOf(r),
      type: typeLabel(r),
      title: r.title,
      dates: span(r, "long") ?? t("notScheduled"),
      due: r.dueOn && r.status !== "done" ? format.dateTime(isoDay(r.dueOn), { dateStyle: "long" }) : null,
      notes: r.notes,
      sentBy: so?.sentBy ? [so.sentBy, so.sentAt ? short(so.sentAt) : null].filter(Boolean).join(" · ") : null,
      approvedBy: so?.approvedBy
        ? [so.approvedBy, so.approvedAt ? short(so.approvedAt) : null].filter(Boolean).join(" · ")
        : null,
      camp: r.source === "sync",
      editHref: `/admin/maintenance/${r.id}/edit` as Route,
      aircraftHref: `/admin/aircraft/${r.aircraftId}#maintenance` as Route,
    };
  };
  /** The card: which aircraft (its photo), what work, and the days. Everything else opens with a click. */
  const card = (r: Row) => {
    const photo = photoOf(r);
    return (
      <>
        <span className="relative -mx-3 -mt-3 mb-3 block aspect-[2/1] overflow-hidden rounded-t-[8px]">
          <Image
            src={photo}
            unoptimized={typeof photo === "string"}
            alt=""
            fill
            sizes="(min-width: 1024px) 280px, 90vw"
            className="object-cover"
            draggable={false}
          />
          <span className="theme-dark absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 to-transparent px-3 pt-8 pb-2">
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold tracking-wide text-white">{r.registration}</span>
              <span className="block truncate text-[11px] text-white/75">{r.model}</span>
            </span>
          </span>
        </span>
        <p className="text-muted text-xs">{typeLabel(r)}</p>
        <p className="mt-0.5 text-sm leading-snug font-medium">{r.title}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="border-border text-muted inline-flex h-6 items-center gap-1.5 rounded-md border px-1.5 text-xs whitespace-nowrap">
            <CalendarDays className="size-3 shrink-0" aria-hidden />
            <span className="first-letter:uppercase">{when(r)}</span>
          </span>
          {r.source === "sync" ? <Badge>{t("syncedFromCamp")}</Badge> : null}
        </div>
      </>
    );
  };
  const items: BoardItem[] = COLUMNS.flatMap((c) =>
    byColumn(c).map((r) => ({
      id: r.id,
      status: c,
      title: r.title,
      registration: r.registration,
      awaitingOther: c === "review" && signOff.get(r.id)?.canApprove === false,
      canApprove: c === "review" && signOff.get(r.id)?.canApprove === true,
      deletable: r.source === "manual",
      card: card(r),
      info: info(r),
      actions: {
        cancel: setMaintenanceStatusAction.bind(null, r.id, "cancelled"),
        remove: deleteMaintenanceAction.bind(null, r.id),
      },
    })),
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        description={canWrite ? t("boardSubtitleDrag") : t("boardSubtitle")}
        actions={
          canWrite ? (
            // One accent per view: when a job waits on this person's approval, « Approuver » has it.
            <PlanMaintenanceSheet aircraft={planOptions} quiet={approvalWaiting} />
          ) : null
        }
      />
      {all.length === 0 ? (
        <EmptyState icon={Wrench} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <MaintenanceBoard
          canWrite={canWrite}
          moveAction={setMaintenanceStatusAction}
          undoAction={undoMaintenanceStatusAction}
          items={items}
        />
      )}
      {cancelled.length > 0 ? (
        <details className="group mt-6">
          <summary className="text-muted hover:text-text inline-flex cursor-pointer list-none items-center gap-1 text-[13px] font-medium [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
            {t("cancelledCount", { count: cancelled.length })}
          </summary>
          <ul className="bg-surface border-border shadow-card divide-border mt-3 divide-y overflow-hidden rounded-xl border">
            {cancelled.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-3 text-sm sm:px-5">
                <span className="text-muted line-through">{r.title}</span>
                <span className="text-muted text-[13px]">
                  {r.registration} · {when(r)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
