"use client";

import { CalendarPlus, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { withdrawFlightRequestAction } from "@/app/actions/flight-requests";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { FormAlert } from "@/components/ui/form-alert";
import { idle } from "@/lib/forms";
import { RequestFlightButton, useRequestFlight, type RequestPrefill } from "./request-flight";

/**
 * What the owner can still do with a request: change or withdraw it while it
 * waits, ask for another date once it's declined. Nothing for read-only logins.
 */
export function RequestRowActions({
  id,
  stage,
  prefill,
}: {
  id: string;
  stage: "requested" | "outboundPlanned" | "declined";
  prefill: RequestPrefill;
}) {
  const t = useTranslations("requestFlight");
  const can = useRequestFlight();
  const [state, withdraw, pending] = useActionState(withdrawFlightRequestAction.bind(null, id), idle);
  if (!can || stage === "outboundPlanned") return null;
  if (stage === "declined")
    return (
      <RequestFlightButton request={prefill} variant="secondary" size="sm">
        <CalendarPlus aria-hidden />
        {t("askAgain")}
      </RequestFlightButton>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RequestFlightButton request={prefill} variant="secondary" size="sm">
        <Pencil aria-hidden />
        {t("change")}
      </RequestFlightButton>
      <form action={withdraw} className="flex flex-wrap items-center gap-2">
        <ConfirmButton
          variant="ghost"
          question={t("withdrawQuestion")}
          confirmLabel={pending ? t("withdrawing") : t("withdrawConfirm")}
          cancelLabel={t("keep")}
        >
          {t("withdraw")}
        </ConfirmButton>
        <FormAlert state={state} />
      </form>
    </div>
  );
}
