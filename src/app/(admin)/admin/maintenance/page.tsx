import { CalendarDays, ChevronRight, ShieldCheck, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { flightFormOptions } from "@/components/admin/flight-options";
import { MaintenanceBoard, type BoardItem } from "@/components/admin/maintenance-board";
import { MaintenanceRowActions } from "@/components/admin/maintenance-row-actions";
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
  const dt = (d: Date) => format.dateTime(d, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const hm = (d: Date) => format.dateTime(d, { hour: "numeric", minute: "2-digit" });
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });
  type Row = (typeof open)[number];
  // A window on one day reads « 28 oct., 9 h – 15 h 02 »; a same-minute window is just its time.
  const range = (a: Date, b: Date) =>
    Math.abs(b.getTime() - a.getTime()) < 60_000
      ? dt(a)
      : zonedDay(a) === zonedDay(b)
        ? `${dt(a)} – ${hm(b)}`
        : `${dt(a)} – ${dt(b)}`;
  /** The dates that matter at each stage; a deadline stays in view until the job is done. */
  const when = (r: Row) => {
    const due = r.dueOn ? t("dueOnDate", { date: day(r.dueOn) }) : null;
    if (r.status === "done") return r.endsAt ? t("doneOn", { date: dt(r.endsAt) }) : (due ?? t("notScheduled"));
    const window = r.startsAt
      ? r.endsAt
        ? range(r.startsAt, r.endsAt)
        : r.status === "planned"
          ? t("from", { date: dt(r.startsAt) })
          : t("startedOn", { date: dt(r.startsAt) })
      : null;
    return [window, due].filter(Boolean).join(" · ") || t("notScheduled");
  };
  const all = [...open, ...closed];
  const byColumn = (c: (typeof COLUMNS)[number]) => all.filter((r) => r.status === c).slice(0, c === "done" ? 30 : 100);
  const cancelled = closed.filter((r) => r.status === "cancelled");
  const firstName = (name: string | null) => name?.split(" ")[0] ?? "";
  /** In review: who sent it, when, and who signs it off, as the card says it. */
  const reviewNote = (r: Row) => {
    const so = signOff.get(r.id);
    if (!so) return undefined;
    return {
      sentBy: t("signOff.sentBy", { name: so.sentBy ?? "—" }),
      when: so.sentAt ? dt(so.sentAt) : null,
      approver: so.mine
        ? so.canApprove
          ? t("signOff.yours")
          : t("signOff.mine")
        : so.sentBy
          ? t("signOff.someoneElse", { name: firstName(so.sentBy) })
          : t("signOff.yours"),
      canApprove: so.canApprove,
    };
  };
  const card = (r: Row, c: (typeof COLUMNS)[number]) => {
    const photo = aircraftPhotoUrl(r.aircraftId, r.photoFileId);
    return (
      <>
        {/* The aircraft first, as a photograph across the card: which plane this is, at a glance. */}
        <Link
          href={`/admin/aircraft/${r.aircraftId}#maintenance`}
          className="group/photo relative -mx-3 -mt-3 mb-3 block aspect-[2/1] overflow-hidden rounded-t-[8px]"
          aria-label={`${r.registration} · ${r.model}`}
          draggable={false}
        >
          <Image
            src={photo ?? aircraftPhoto(r.model)}
            unoptimized={Boolean(photo)}
            alt=""
            fill
            sizes="(min-width: 1024px) 280px, 90vw"
            className="object-cover transition-transform duration-500 group-hover/photo:scale-[1.03]"
            draggable={false}
          />
          <span className="theme-dark absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 to-transparent px-3 pt-8 pb-2">
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold tracking-wide text-white">{r.registration}</span>
              <span className="block truncate text-[11px] text-white/75">{r.model}</span>
            </span>
          </span>
        </Link>
        <p className="text-muted text-xs">{t.has(`types.${r.type}`) ? t(`types.${r.type}`) : r.type}</p>
        <p className="mt-0.5 text-sm leading-snug font-medium">{r.title}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="border-border text-muted inline-flex min-h-6 items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs leading-4">
            <CalendarDays className="size-3 shrink-0" aria-hidden />
            <span className="first-letter:uppercase">{when(r)}</span>
          </span>
          {r.source === "sync" ? <Badge>{t("syncedFromCamp")}</Badge> : null}
        </div>
        {c === "done" ? (
          // Finished work: who signed it off, and the aircraft's history where it's kept.
          <div className="border-border mt-3 flex flex-col gap-1.5 border-t pt-2.5">
            {signOff.get(r.id)?.approvedBy ? (
              <p className="text-muted flex items-center gap-1.5 text-xs">
                <ShieldCheck className="text-success size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                {t("signOff.approvedBy", { name: signOff.get(r.id)!.approvedBy! })}
              </p>
            ) : null}
            <Link
              href={`/admin/aircraft/${r.aircraftId}#history`}
              className="text-muted hover:text-text text-xs font-medium underline-offset-4 hover:underline"
            >
              {t("seeHistory")}
            </Link>
          </div>
        ) : null}
        {canWrite && c !== "done" ? (
          <div className="border-border mt-3 border-t pt-2.5">
            <MaintenanceRowActions
              id={r.id}
              status={r.status}
              review={r.status === "review" ? reviewNote(r) : undefined}
              deletable={r.source === "manual"}
              actions={{
                cancel: setMaintenanceStatusAction.bind(null, r.id, "cancelled"),
                remove: deleteMaintenanceAction.bind(null, r.id),
              }}
            />
          </div>
        ) : null}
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
      card: card(r, c),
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
