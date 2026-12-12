"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { FormAlert } from "@/components/ui/form-alert";
import { idle, type FormState } from "@/lib/forms";

type Action = (s: FormState) => Promise<FormState>;
type Status = "planned" | "in_progress" | "review" | "done" | "cancelled";

/**
 * A job's next step, one button (Commencer, Envoyer en vérification,
 * Approuver), with the rest (send back, edit, cancel, delete) behind « ⋯ ».
 */
export function MaintenanceRowActions({
  id,
  status,
  actions,
  awaitingOther = false,
  deletable = false,
}: {
  id: string;
  status: Status;
  /** In review, sent there by this person: someone else approves it. */
  awaitingOther?: boolean;
  /** Entered here rather than synced from CAMP, so it can be deleted here. */
  deletable?: boolean;
  actions: { start: Action; review: Action; done: Action; back: Action; cancel: Action; remove: Action };
}) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  const next =
    status === "planned" ? "start" : status === "in_progress" ? "review" : status === "review" ? "done" : null;
  const [state, nextAction, pending] = useActionState(next ? actions[next] : actions.cancel, idle);
  const [backState, backAction] = useActionState(actions.back, idle);
  const [cancelState, cancelAction] = useActionState(actions.cancel, idle);
  const [removeState, removeAction, removing] = useActionState(actions.remove, idle);
  const [more, setMore] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!next) return null;

  return (
    <div className="flex flex-col gap-2">
      <FormAlert state={state} />
      <FormAlert state={backState} />
      <FormAlert state={cancelState} />
      <FormAlert state={removeState} />
      <div className="flex flex-wrap items-center gap-1">
        {next === "done" && awaitingOther ? (
          <p className="text-muted text-xs">{t("awaitingOther")}</p>
        ) : (
          <form action={nextAction}>
            <Button
              type="submit"
              size="sm"
              variant={next === "done" ? "primary" : "secondary"}
              className="h-7 px-3 text-xs"
              disabled={pending}
            >
              {t(`next.${next}`)}
            </Button>
          </form>
        )}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="text-muted hover:text-text size-7"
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
            <form action={backAction}>
              <Button type="submit" size="sm" variant="ghost">
                {t("sendBack")}
              </Button>
            </form>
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
