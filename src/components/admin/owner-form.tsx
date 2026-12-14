"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { SelectField } from "@/components/ui/select";
import { TextareaField } from "@/components/ui/textarea";
import { idle, submitted, type FormState } from "@/lib/forms";
import { FieldRow, FormActions, FormSection } from "./page-parts";

type Defaults = {
  type: "person" | "company";
  legalName: string;
  email: string | null;
  phone: string | null;
  locale: "fr" | "en";
  notes: string | null;
};

export function OwnerForm({
  action,
  defaults,
  cancelHref,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  defaults?: Defaults;
  cancelHref: string;
}) {
  const t = useTranslations("owners");
  const tf = useTranslations("formErrors");
  const [state, formAction, pending] = useActionState(action, idle);
  const err = (field: string) =>
    state.status === "error" && state.fields?.[field] ? tf(`fields.${field}`) : undefined;

  return (
    <form action={formAction} className="flex flex-col gap-5 sm:gap-6" noValidate>
      <FormAlert state={state} />
      <FormSection title={t("formSections.identity")}>
        <SelectField
          id="type"
          name="type"
          label={t("type")}
          defaultValue={submitted(state, "type", defaults?.type ?? "person")}
          error={err("type")}
        >
          <option value="person">{t("types.person")}</option>
          <option value="company">{t("types.company")}</option>
        </SelectField>
        <Field
          id="legalName"
          name="legalName"
          label={t("legalName")}
          defaultValue={submitted(state, "legalName", defaults?.legalName)}
          error={err("legalName")}
          required
          autoFocus
        />
      </FormSection>
      <FormSection title={t("formSections.contact")} description={t("formSections.contactBody")}>
        <FieldRow>
          <Field
            id="email"
            name="email"
            type="email"
            label={t("email")}
            defaultValue={submitted(state, "email", defaults?.email)}
            error={err("email")}
            hint={t("emailHint")}
          />
          <Field
            id="phone"
            name="phone"
            type="tel"
            label={t("phone")}
            defaultValue={submitted(state, "phone", defaults?.phone)}
            error={err("phone")}
          />
        </FieldRow>
        <SelectField
          id="locale"
          name="locale"
          label={t("language")}
          defaultValue={submitted(state, "locale", defaults?.locale ?? "fr")}
        >
          <option value="fr">Français</option>
          <option value="en">English</option>
        </SelectField>
      </FormSection>
      <FormSection title={t("formSections.team")} description={t("formSections.teamBody")}>
        <TextareaField
          id="notes"
          name="notes"
          label={t("notes")}
          defaultValue={submitted(state, "notes", defaults?.notes)}
        />
      </FormSection>
      <FormActions>
        <Button type="submit" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </Button>
        <Button asChild variant="ghost">
          <Link href={cancelHref as never}>{t("cancel")}</Link>
        </Button>
      </FormActions>
    </form>
  );
}
