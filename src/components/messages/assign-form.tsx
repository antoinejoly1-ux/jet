"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormAlert } from "@/components/ui/form-alert";
import { Select } from "@/components/ui/select";
import { idle, type FormState } from "@/lib/forms";

/** Picking someone saves straight away; there's no separate button. */
export function AssignForm({
  action,
  current,
  people,
}: {
  action: (s: FormState, d: FormData) => Promise<FormState>;
  current: string;
  people: { id: string; name: string }[];
}) {
  const t = useTranslations("messages");
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction} className="order-last flex w-full items-center gap-2 md:order-none md:w-auto">
      <FormAlert state={state} />
      <label htmlFor="assignee" className="text-muted text-[13px] whitespace-nowrap">
        {t("assignedTo")}
      </label>
      <Select
        key={current}
        id="assignee"
        name="assignee"
        defaultValue={current}
        disabled={pending}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="h-9 flex-1 rounded-full md:h-8 md:w-48 md:flex-none md:text-[13px]"
      >
        <option value="">{t("unassigned")}</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
    </form>
  );
}
