"use client";

import { ArrowRightLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { SelectField } from "@/components/ui/select";
import { TextareaField } from "@/components/ui/textarea";
import { idle, submitted, type FormState } from "@/lib/forms";

type Action = (prev: FormState, data: FormData) => Promise<FormState>;

/**
 * Approve with the share billed (who flew), or send back to the pilot with a
 * note. When this person can issue the company's invoice, approving issues it
 * too, after one confirmation: the report and its invoice are one step.
 */
export function ReviewForms({
  approve,
  sendBack,
  shares,
  shareId,
  needsUsdRate = false,
  invoice = null,
  hours,
}: {
  approve: Action;
  sendBack: Action;
  shares: { id: string; label: string; owner: string }[];
  shareId: string | null;
  /** Some receipts are in USD: finance enters the rate that turns them into CAD. */
  needsUsdRate?: boolean;
  /** Set when approving also issues the invoice: whether the company charges GST/QST. */
  invoice?: { taxable: boolean } | null;
  /** The flight time, as shown when the hours move to another owner. */
  hours: string;
}) {
  const t = useTranslations("flightReports");
  const ti = useTranslations("invoiceDetail");
  const tf = useTranslations("formErrors");
  const [approveState, approveAction, approving] = useActionState(approve, idle);
  const [returnState, returnAction, returning] = useActionState(sendBack, idle);
  const [returningOpen, setReturningOpen] = useState(returnState.status === "error");
  const [chosen, setChosen] = useState(submitted(approveState, "shareId", shareId));
  const [asking, setAsking] = useState(false);
  const [zeroRated, setZeroRated] = useState(false);
  const from = shares.find((s) => s.id === shareId);
  const to = shares.find((s) => s.id === chosen);
  const moving = Boolean(shareId && chosen && chosen !== shareId && to);
  return (
    <div className="flex flex-col gap-6">
      <form action={approveAction} className="flex flex-col gap-4">
        <FormAlert state={approveState} />
        <SelectField
          id="review-share"
          name="shareId"
          label={t("billedTo")}
          value={chosen}
          onChange={(e) => setChosen(e.target.value)}
          required
        >
          <option value="" disabled>
            {t("chooseShare")}
          </option>
          {shares.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </SelectField>
        {moving ? (
          <p role="status" className="bg-accent-soft text-text -mt-1 flex gap-2 rounded-lg px-3 py-2.5 text-[13px]">
            <ArrowRightLeft className="text-accent mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              {from
                ? t("hoursWillMove", { hours, from: from.owner, to: to!.owner })
                : t("hoursWillCharge", { hours, to: to!.owner })}
            </span>
          </p>
        ) : null}
        {needsUsdRate ? (
          <Field
            id="review-usd-rate"
            name="usdRate"
            label={t("usdRate")}
            hint={t("usdRateHint")}
            inputMode="decimal"
            placeholder="1,3850"
            defaultValue={submitted(approveState, "usdRate")}
            error={approveState.status === "error" && approveState.fields?.usdRate ? tf("fields.usdRate") : undefined}
            required
          />
        ) : null}
        {invoice ? (
          <>
            <input type="hidden" name="invoice" value="1" />
            {invoice.taxable ? (
              <label className="flex min-h-11 items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  name="zeroRated"
                  checked={zeroRated}
                  onChange={(e) => setZeroRated(e.target.checked)}
                  className="mt-1"
                />
                <span>
                  <span className="font-medium">{ti("zeroRated")}</span>
                  <span className="text-muted block text-xs">{ti("zeroRatedHint")}</span>
                </span>
              </label>
            ) : null}
            {asking ? (
              <div className="border-border bg-surface-sunken flex flex-col gap-3 rounded-xl border p-3.5">
                <p className="text-sm">
                  {t("approveConfirm", { owner: to?.owner ?? "—" })}
                  {zeroRated ? <span className="text-muted"> {t("approveConfirmZeroRated")}</span> : null}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={approving || !to}>
                    {approving ? t("approving") : t("approveYes")}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
                    {ti("notYet")}
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="button" disabled={shares.length === 0 || !to} onClick={() => setAsking(true)}>
                {t("approveAndInvoice")}
              </Button>
            )}
          </>
        ) : (
          <Button type="submit" disabled={approving || shares.length === 0}>
            {approving ? t("approving") : t("approve")}
          </Button>
        )}
      </form>
      {returningOpen ? (
        <form action={returnAction} className="border-border flex flex-col gap-3 border-t pt-6">
          <FormAlert state={returnState} />
          <TextareaField
            id="review-note"
            name="note"
            label={t("returnNote")}
            placeholder={t("returnNotePlaceholder")}
            rows={3}
            required
            defaultValue={submitted(returnState, "note")}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="secondary" disabled={returning}>
              {t("sendBack")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setReturningOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="ghost" onClick={() => setReturningOpen(true)}>
          {t("sendBackOpen")}
        </Button>
      )}
    </div>
  );
}
