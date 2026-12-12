"use client";

import { ArrowRight, Check, Hourglass, MoreHorizontal, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { FormAlert } from "@/components/ui/form-alert";
import { idle, type FormState } from "@/lib/forms";
import { useMaintenanceBoard } from "./maintenance-board";

type Action = (s: FormState) => Promise<FormState>;
type Status = "planned" | "in_progress" | "review" | "done" | "cancelled";

/** Who sent the job to review and who may approve it, already put into words by the page. */
export type ReviewNote = {
  /** « Sent for review by Danielle Morin », with when. */
  sentBy: string;
  when: string | null;
  /** Who approves: « Your approval is needed », « Anyone on the team but Danielle », or « You sent it ». */
  approver: string;
  canApprove: boolean;
};

/**
 * A job's next step, one button (Start work, Send for review, Approve), with the rest
 * (send back, edit, cancel, delete) behind « ⋯ ». In review, the card says who sent the
 * work there and who signs it off. Moves go through the board, which confirms an approval
 * and offers « Undo » after the others.
 */
export function MaintenanceRowActions({
  id,
  status,
  actions,
  review,
  deletable = false,
}: {
  id: string;
  status: Status;
  review?: ReviewNote;
  /** Entered here rather than synced from CAMP, so it can be deleted here. */
  deletable?: boolean;
  actions: { cancel: Action; remove: Action };
}) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  const board = useMaintenanceBoard();
  const next =
    status === "planned" ? "in_progress" : status === "in_progress" ? "review" : status === "review" ? "done" : null;
  const [cancelState, cancelAction] = useActionState(actions.cancel, idle);
  const [removeState, removeAction, removing] = useActionState(actions.remove, idle);
  const [more, setMore] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!next || !board) return null;
  const label = next === "in_progress" ? t("next.start") : next === "review" ? t("next.review") : t("next.done");
  const approve = next === "done";

  return (
    <div className="flex flex-col gap-2.5">
      <FormAlert state={cancelState} />
      <FormAlert state={removeState} />
      {review ? (
        <div className="bg-warning/8 border-warning/25 flex flex-col gap-1 rounded-md border px-2.5 py-2 text-xs leading-4">
          <p className="flex items-start gap-1.5">
            <Hourglass className="text-warning mt-px size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
            <span>
              <span className="font-medium">{review.sentBy}</span>
              {review.when ? <span className="text-muted"> · {review.when}</span> : null}
            </span>
          </p>
          <p className="text-muted flex items-start gap-1.5">
            <ShieldCheck className="mt-px size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
            {review.approver}
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1">
        {approve && review && !review.canApprove ? null : (
          <Button
            type="button"
            size="sm"
            variant={approve ? "primary" : "secondary"}
            className="h-7 px-3 text-xs"
            onClick={() => board.request(id, next)}
          >
            {approve ? <Check aria-hidden /> : null}
            {label}
            {approve ? null : <ArrowRight aria-hidden />}
          </Button>
        )}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="text-muted hover:text-text ml-auto size-7"
          aria-expanded={more}
          aria-label={t("moreActions")}
          onClick={() => setMore((m) => !m)}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </div>
      {more ? (
        <div className="border-border -mx-1 flex flex-col items-start gap-0.5 border-t pt-2 [&_button]:h-7 [&_button]:text-xs [&>a]:h-7 [&>a]:text-xs">
          {status === "review" ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => board.request(id, "in_progress")}>
              {t("sendBack")}
            </Button>
          ) : null}
          <Button asChild size="sm" variant="ghost">
            <Link href={`/admin/maintenance/${id}/edit`}>{t("edit")}</Link>
          </Button>
          <form action={cancelAction}>
            <ConfirmButton
              variant="ghost"
              question={t("cancelQuestion")}
              confirmLabel={t("cancelJob")}
              cancelLabel={tc("cancel")}
            >
              {t("cancelJob")}
            </ConfirmButton>
          </form>
          {deletable ? (
            confirmDelete ? (
              // One more tap, right where the finger already is: the question, then Delete · Cancel.
              <form
                action={removeAction}
                role="group"
                aria-label={t("deleteQuestion")}
                className="flex w-full flex-col gap-1.5 px-1 pt-1"
              >
                <p className="px-3 text-xs font-medium">{t("deleteQuestion")}</p>
                <div className="flex items-center gap-1">
                  <Button type="submit" size="sm" variant="danger" className="px-3" disabled={removing} autoFocus>
                    {t("delete")}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    {tc("cancel")}
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-danger hover:text-danger"
                onClick={() => setConfirmDelete(true)}
              >
                {t("delete")}
              </Button>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
