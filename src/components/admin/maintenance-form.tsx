"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { SelectField } from "@/components/ui/select";
import { TextareaField } from "@/components/ui/textarea";
import { idle, submitted, type FormState } from "@/lib/forms";
import { cn } from "@/lib/utils";
import type { AircraftOption } from "./flight-form";
import { FieldRow, FormActions, FormSection } from "./page-parts";

export const MAINTENANCE_TYPES = ["inspection", "unscheduled", "upgrade", "other"] as const;

export type MaintenanceDefaults = {
  aircraftId: string;
  type: string;
  title: string;
  dueOn: string;
  startsAt: string;
  endsAt: string;
  notes: string;
};

export function MaintenanceForm({
  action,
  aircraft,
  defaults,
  onCancel,
  onSuccess,
  inSheet = false,
}: {
  action: (s: FormState, d: FormData) => Promise<FormState>;
  aircraft: AircraftOption[];
  defaults?: MaintenanceDefaults;
  /** In a sheet, « Cancel » closes it rather than leaving the page. */
  onCancel?: () => void;
  /** Called once the action succeeds without redirecting (the board's sheet). */
  onSuccess?: () => void;
  /** Sections without their cards, separated by hairlines: the sheet is already the card. */
  inSheet?: boolean;
}) {
  const t = useTranslations("maintenance");
  const tf = useTranslations("formErrors");
  const [state, formAction, pending] = useActionState(action, idle);
  const err = (f: string) => (state.status === "error" && state.fields?.[f] ? tf(`fields.${f}`) : undefined);
  const editing = !!defaults;
  useEffect(() => {
    if (state.status === "success") onSuccess?.();
  }, [state, onSuccess]);
  const section = (first = false) =>
    inSheet
      ? cn(
          "rounded-none border-0 bg-transparent p-0 shadow-none sm:p-0",
          !first && "border-border border-t pt-5 sm:pt-6",
        )
      : undefined;

  return (
    <form action={formAction} className="flex flex-col gap-5 sm:gap-6" noValidate>
      <FormAlert state={state} />
      <FormSection title={t("formSections.work")} className={section(true)}>
        <FieldRow>
          {editing ? (
            <input type="hidden" name="aircraftId" value={defaults.aircraftId} />
          ) : (
            <SelectField
              id="aircraftId"
              name="aircraftId"
              label={t("aircraft")}
              defaultValue={submitted(state, "aircraftId")}
              error={err("aircraftId")}
            >
              <option value="" disabled>
                {t("chooseAircraft")}
              </option>
              {aircraft.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </SelectField>
          )}
          <SelectField
            id="type"
            name="type"
            label={t("type")}
            defaultValue={submitted(state, "type", defaults?.type ?? "inspection")}
            error={err("type")}
          >
            {MAINTENANCE_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`types.${type}`)}
              </option>
            ))}
          </SelectField>
        </FieldRow>
        <Field
          id="title"
          name="title"
          label={t("titleField")}
          placeholder={t("titlePlaceholder")}
          defaultValue={submitted(state, "title", defaults?.title)}
          error={err("title")}
          required
        />
      </FormSection>
      <FormSection title={t("formSections.when")} description={t("formSections.whenBody")} className={section()}>
        <FieldRow>
          <Field
            id="startsAt"
            name="startsAt"
            type="datetime-local"
            label={t("startsAt")}
            hint={t("windowHint")}
            defaultValue={submitted(state, "startsAt", defaults?.startsAt)}
            error={err("startsAt")}
          />
          <Field
            id="endsAt"
            name="endsAt"
            type="datetime-local"
            label={t("endsAt")}
            defaultValue={submitted(state, "endsAt", defaults?.endsAt)}
            error={err("endsAt")}
          />
        </FieldRow>
        <FieldRow>
          <Field
            id="dueOn"
            name="dueOn"
            type="date"
            label={t("dueOn")}
            hint={t("dueOnHint")}
            defaultValue={submitted(state, "dueOn", defaults?.dueOn)}
            error={err("dueOn")}
          />
        </FieldRow>
      </FormSection>
      <FormSection title={t("formSections.notes")} className={section()}>
        <TextareaField
          id="notes"
          name="notes"
          label={t("notes")}
          rows={3}
          defaultValue={submitted(state, "notes", defaults?.notes)}
        />
      </FormSection>
      <FormActions>
        <Button type="submit" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t("cancel")}
          </Button>
        ) : (
          <Button asChild variant="ghost">
            <Link href="/admin/maintenance">{t("cancel")}</Link>
          </Button>
        )}
      </FormActions>
    </form>
  );
}
