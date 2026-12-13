"use client";

import { Ban, CalendarDays, CheckCircle2, ExternalLink, Pencil, ShieldCheck, Trash2, X } from "lucide-react";
import type { Route } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { idle, type FormState } from "@/lib/forms";
import type { BoardColumn } from "@/lib/maintenance-board";
import { cn } from "@/lib/utils";

type Action = (s: FormState) => Promise<FormState>;

/** Everything the details sheet shows about a job, already put into words by the page. */
export type JobInfo = {
  registration: string;
  model: string;
  photo: StaticImageData | string;
  type: string;
  title: string;
  /** « December 26 – 29, 2026 », or « Date to be confirmed ». */
  dates: string;
  due: string | null;
  notes: string | null;
  /** « Danielle Morin · Dec 11 ». */
  sentBy: string | null;
  approvedBy: string | null;
  camp: boolean;
  editHref: Route;
  aircraftHref: Route;
};

export type JobActions = { cancel: Action; remove: Action };

/**
 * The « ⋯ » menu on a card: a small floating panel over the card rather than a list that
 * pushes the card open. Edit, Mark complete (or Approve, in review), Cancel work, Delete.
 */
export function JobMenu({
  status,
  canApprove,
  deletable,
  editHref,
  actions,
  onMarkComplete,
  onClose,
}: {
  status: BoardColumn;
  canApprove: boolean;
  deletable: boolean;
  editHref: Route;
  actions: JobActions;
  onMarkComplete: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  const [cancelState, cancelAction] = useActionState(actions.cancel, idle);
  const [removeState, removeAction, removing] = useActionState(actions.remove, idle);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (panel.current?.contains(target) || target.closest("[data-menu-toggle]")) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);

  const item = "flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] hover:bg-surface-muted";
  const waitingOnColleague = status === "review" && !canApprove;
  return (
    <div
      ref={panel}
      data-no-drag
      role="group"
      aria-label={t("moreActions")}
      className="animate-rise bg-surface border-border shadow-float absolute top-11 right-2 z-30 w-56 rounded-xl border p-1.5"
    >
      <FormAlert state={cancelState} />
      <FormAlert state={removeState} />
      {confirmDelete || confirmCancel ? (
        // One more tap, where the finger already is: the question, then the answer.
        <form
          action={confirmDelete ? removeAction : cancelAction}
          role="group"
          aria-label={confirmDelete ? t("deleteQuestion") : t("cancelQuestion")}
          className="flex flex-col gap-2 p-1.5"
        >
          <p className="text-[13px] font-medium">{confirmDelete ? t("deleteQuestion") : t("cancelQuestion")}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="submit" size="sm" variant="danger" className="px-3" disabled={removing} autoFocus>
              {confirmDelete ? t("delete") : t("cancelJob")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setConfirmDelete(false);
                setConfirmCancel(false);
              }}
            >
              {tc("cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <Link href={editHref} className={item}>
            <Pencil className="text-muted size-4" strokeWidth={1.75} aria-hidden />
            {t("edit")}
          </Link>
          {status !== "done" ? (
            <button
              type="button"
              className={cn(item, waitingOnColleague && "text-muted pointer-events-none")}
              disabled={waitingOnColleague}
              onClick={() => {
                onClose();
                onMarkComplete();
              }}
            >
              <CheckCircle2 className="text-success size-4" strokeWidth={1.75} aria-hidden />
              <span className="min-w-0">
                {status === "review" ? t("next.done") : t("markComplete")}
                {waitingOnColleague ? <span className="text-muted block text-xs">{t("signOff.mine")}</span> : null}
              </span>
            </button>
          ) : null}
          {status !== "done" ? (
            <button type="button" className={item} onClick={() => setConfirmCancel(true)}>
              <Ban className="text-muted size-4" strokeWidth={1.75} aria-hidden />
              {t("cancelJob")}
            </button>
          ) : null}
          {deletable ? (
            <button type="button" className={cn(item, "text-danger")} onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
              {t("delete")}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 py-2.5 text-sm sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/**
 * A job, opened from its card: the aircraft, the work, its dates and who did what.
 * In approve mode it is the sign-off itself: the same facts, then « Approve and close ».
 */
export function JobSheet({
  info,
  status,
  statusLabel,
  mode,
  canWrite,
  canApprove,
  onApprove,
  onMarkComplete,
  onAskApproval,
  onClose,
}: {
  info: JobInfo | null;
  status: BoardColumn | null;
  statusLabel: string;
  mode: "details" | "approve";
  canWrite: boolean;
  canApprove: boolean;
  onApprove: () => void;
  onMarkComplete: () => void;
  onAskApproval: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("maintenance");
  const dialog = useRef<HTMLDialogElement>(null);
  const open = info !== null;
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const approve = mode === "approve";
  return (
    <dialog
      ref={dialog}
      aria-labelledby="job-title"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      className="bg-surface text-text border-border shadow-float m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-hidden overflow-y-auto rounded-2xl border p-0 backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      {info && status ? (
        <div className="flex flex-col">
          <div className="relative aspect-[16/7] w-full overflow-hidden">
            <Image
              src={info.photo}
              alt=""
              fill
              sizes="512px"
              unoptimized={typeof info.photo === "string"}
              className="object-cover"
            />
            <span className="theme-dark absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-6 pt-12 pb-4">
              <span className="block text-base font-semibold tracking-wide text-white">{info.registration}</span>
              <span className="block text-[13px] text-white/75">{info.model}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("details.close")}
              className="bg-glass-strong border-glass-line absolute top-3 right-3 flex size-9 items-center justify-center rounded-full border text-white backdrop-blur-md"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div className="flex flex-col gap-4 p-6">
            <div>
              <p className="text-muted flex flex-wrap items-center gap-2 text-xs">
                {info.type}
                <Badge>{statusLabel}</Badge>
                {info.camp ? <Badge>{t("details.camp")}</Badge> : null}
                <Link
                  href={info.aircraftHref}
                  className="text-muted hover:text-text ml-auto inline-flex items-center gap-1 text-xs font-medium transition-colors"
                >
                  {t("details.aircraft")}
                  <ExternalLink className="size-3.5" aria-hidden />
                </Link>
              </p>
              <h2 id="job-title" className="mt-1.5 text-xl leading-7 font-normal tracking-[-0.01em] text-balance">
                {approve ? t("approve.title", { title: info.title }) : info.title}
              </h2>
            </div>
            <dl className="divide-border border-border divide-y border-y">
              <Fact label={t("details.dates")}>
                <span className="inline-flex items-center gap-1.5 first-letter:uppercase">
                  <CalendarDays className="text-muted size-3.5 shrink-0" aria-hidden />
                  {info.dates}
                </span>
              </Fact>
              {info.due ? <Fact label={t("details.due")}>{info.due}</Fact> : null}
              {info.sentBy ? <Fact label={t("details.sentBy")}>{info.sentBy}</Fact> : null}
              {info.approvedBy ? (
                <Fact label={t("details.approvedBy")}>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="text-success size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                    {info.approvedBy}
                  </span>
                </Fact>
              ) : null}
              <Fact label={t("details.notes")}>
                {info.notes ? (
                  <span className="whitespace-pre-line">{info.notes}</span>
                ) : (
                  <span className="text-muted">{t("details.noNotes")}</span>
                )}
              </Fact>
            </dl>
            {approve ? (
              <p className="text-muted text-sm leading-relaxed">
                {t("approve.body", { registration: info.registration })}
              </p>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
              {approve ? (
                <>
                  <Button type="button" variant="ghost" onClick={onClose}>
                    {t("approve.cancel")}
                  </Button>
                  <Button type="button" autoFocus onClick={onApprove}>
                    <ShieldCheck aria-hidden />
                    {t("approve.confirm")}
                  </Button>
                </>
              ) : (
                <>
                  {canWrite ? (
                    <Button asChild variant="secondary">
                      <Link href={info.editHref}>
                        <Pencil aria-hidden />
                        {t("edit")}
                      </Link>
                    </Button>
                  ) : null}
                  {canWrite && status === "review" && canApprove ? (
                    <Button type="button" onClick={onAskApproval}>
                      <CheckCircle2 aria-hidden />
                      {t("next.done")}
                    </Button>
                  ) : null}
                  {canWrite && (status === "planned" || status === "in_progress") ? (
                    <Button type="button" onClick={onMarkComplete}>
                      <CheckCircle2 aria-hidden />
                      {t("markComplete")}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
