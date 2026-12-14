"use client";

import type { Route } from "next";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { fieldClass } from "@/components/ui/input";
import { idle, type FormState } from "@/lib/forms";
import { cn } from "@/lib/utils";

type Action = (s: FormState, d: FormData) => Promise<FormState>;

/**
 * A request's two answers: Schedule (the plan form, filled in) or Decline,
 * which asks for the reason the owner will read before it goes.
 */
export function RequestQueueActions({
  id,
  nextLeg,
  decline,
}: {
  id: string;
  nextLeg: "outbound" | "return";
  decline: Action;
}) {
  const t = useTranslations("flights.requests");
  const tf = useTranslations("formErrors");
  const [declining, setDeclining] = useState(false);
  const [state, action, pending] = useActionState(async (s: FormState, d: FormData) => {
    const next = await decline(s, d);
    if (next.status === "success") setDeclining(false);
    return next;
  }, idle);
  const reasonError = state.status === "error" && state.fields?.reason ? tf("fields.reason") : undefined;

  if (declining)
    return (
      <form action={action} className="animate-rise flex w-full flex-col gap-2 lg:w-[22rem]">
        {state.status === "error" && !state.fields ? <FormAlert state={state} /> : null}
        <label htmlFor={`decline-${id}`} className="text-[13px] font-medium">
          {t("declineReason")}
        </label>
        <textarea
          id={`decline-${id}`}
          name="reason"
          rows={2}
          autoFocus
          required
          maxLength={500}
          placeholder={t("declinePlaceholder")}
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={reasonError ? `decline-${id}-error` : undefined}
          className={cn(fieldClass, "h-auto py-2 sm:text-sm")}
        />
        {reasonError ? (
          <p id={`decline-${id}-error`} className="text-danger text-xs font-medium">
            {reasonError}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => setDeclining(false)}>
            {t("close")}
          </Button>
          <Button type="submit" size="sm" variant="danger" disabled={pending}>
            {pending ? t("declining") : t("declineConfirm")}
          </Button>
        </div>
      </form>
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="ghost" onClick={() => setDeclining(true)}>
        {t("decline")}
      </Button>
      <Button asChild size="sm">
        <Link href={`/admin/flights/new?request=${id}` as Route}>
          {nextLeg === "return" ? t("planReturn") : t("schedule")}
        </Link>
      </Button>
    </div>
  );
}
