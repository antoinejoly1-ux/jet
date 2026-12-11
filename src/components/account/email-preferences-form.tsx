"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { idle, type FormState } from "@/lib/forms";

export function EmailPreferencesForm({
  action,
  preferences,
  disabled,
}: {
  action: (s: FormState, d: FormData) => Promise<FormState>;
  preferences: { type: string; email: boolean }[];
  disabled?: boolean;
}) {
  const t = useTranslations("account");
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction} className="flex flex-col gap-3 pb-4">
      <FormAlert state={state} />
      <fieldset className="divide-border flex flex-col divide-y" disabled={disabled}>
        <legend className="sr-only">{t("emailsTitle")}</legend>
        {preferences.map((p) => (
          <label key={p.type} className="flex cursor-pointer items-center justify-between gap-4 py-3.5">
            <span className="min-w-0 text-sm">
              <span className="block font-medium">{t(`emailTypes.${p.type}.label`)}</span>
              <span className="text-muted mt-0.5 block">{t(`emailTypes.${p.type}.hint`)}</span>
            </span>
            <span className="relative inline-flex shrink-0">
              <input type="checkbox" name="on" value={p.type} defaultChecked={p.email} className="peer sr-only" />
              <span
                aria-hidden
                className="bg-surface-muted border-border peer-checked:bg-accent peer-checked:border-accent peer-focus-visible:ring-accent/50 h-6 w-10 rounded-full border transition-colors peer-focus-visible:ring-2 peer-disabled:opacity-50"
              />
              <span
                aria-hidden
                className="bg-surface shadow-card pointer-events-none absolute top-1 left-1 size-4 rounded-full transition-transform peer-checked:translate-x-4"
              />
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-muted text-xs">{t("emailsAlwaysOn")}</p>
      <div>
        <Button type="submit" size="sm" variant="secondary" disabled={pending || disabled}>
          {t("saveEmails")}
        </Button>
      </div>
    </form>
  );
}
