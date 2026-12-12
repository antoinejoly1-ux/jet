"use client";

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { planMaintenanceInPlaceAction } from "@/app/(admin)/admin/maintenance/actions";
import { Button } from "@/components/ui/button";
import type { AircraftOption } from "./flight-form";
import { MaintenanceForm } from "./maintenance-form";

/**
 * « Plan maintenance » over the board: the same form as /admin/maintenance/new,
 * in a dialog on wider screens and a bottom sheet on phones. Saving closes it,
 * the board refreshes behind it and the toast confirms. The button stays a link
 * to the full page, for a new tab or without JavaScript.
 */
export function PlanMaintenanceSheet({
  aircraft,
  quiet = false,
}: {
  aircraft: AircraftOption[];
  /** A pebble instead of the accent: the board has an approval waiting, which takes the accent. */
  quiet?: boolean;
}) {
  const t = useTranslations("maintenance");
  const dialog = useRef<HTMLDialogElement>(null);
  // A fresh form each time the sheet opens.
  const [session, setSession] = useState(0);
  const close = useCallback(() => dialog.current?.close(), []);

  return (
    <>
      <Button asChild size="sm" variant={quiet ? "secondary" : "primary"}>
        <Link
          href="/admin/maintenance/new"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            setSession((s) => s + 1);
            dialog.current?.showModal();
            // The sheet is kept between openings: start each one at its top.
            dialog.current?.scrollTo({ top: 0 });
          }}
        >
          <Plus aria-hidden />
          {t("new")}
        </Link>
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="plan-maintenance-title"
        className="bg-surface text-text border-border shadow-float fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl border p-0 backdrop:bg-black/40 backdrop:backdrop-blur-[2px] sm:inset-0 sm:m-auto sm:max-h-[min(88dvh,860px)] sm:max-w-xl sm:rounded-2xl"
        onClick={(e) => {
          // A click on the backdrop (the dialog itself, outside the panel) closes it.
          if (e.target === dialog.current) close();
        }}
      >
        <div className="bg-surface border-border sticky top-0 z-10 flex items-start justify-between gap-4 border-b px-5 pt-5 pb-4 sm:px-7 sm:pt-7 sm:pb-5">
          <div className="min-w-0">
            <h2 id="plan-maintenance-title" className="text-xl leading-7 font-normal tracking-[-0.01em]">
              {t("newTitle")}
            </h2>
            <p className="text-muted mt-1 text-sm">{t("newSubtitle")}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t("close")}
            className="text-muted hover:text-text hover:bg-surface-muted -mt-1 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-full"
          >
            <X className="size-5" strokeWidth={1.5} aria-hidden />
          </button>
        </div>
        <div className="px-5 pt-5 pb-5 sm:px-7 sm:pt-6 sm:pb-7">
          <MaintenanceForm
            key={session}
            action={planMaintenanceInPlaceAction}
            aircraft={aircraft}
            onCancel={close}
            onSuccess={close}
            inSheet
          />
        </div>
      </dialog>
    </>
  );
}
