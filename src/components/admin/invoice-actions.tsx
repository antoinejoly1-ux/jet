"use client";

import { Ban, Check, CircleDollarSign, MoreHorizontal, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { SelectField } from "@/components/ui/select";
import { formatMoney } from "@/lib/format";
import { idle, submitted, type FormState } from "@/lib/forms";
import { PAYMENT_METHODS } from "@/lib/ledger-labels";
import { cn } from "@/lib/utils";

type Action = (s: FormState, d: FormData) => Promise<FormState>;

export type InvoicePayment = {
  id: string;
  occurredOn: string;
  amountCents: number;
  labelKey: string | null;
  description: string | null;
  reversedOn: string | null;
};

type Invoice = {
  number: string;
  status: "issued" | "paid" | "void";
  totalCents: number;
  paidCents: number;
  currency: "CAD" | "USD";
  /** The invoice's page, or its uploaded PDF (opens in a new tab). */
  open?: { href: string; external: boolean } | null;
  payments: InvoicePayment[];
};

/**
 * What finance does with an invoice, behind one "⋯" (list) or as buttons
 * (invoice page): record a payment (all or part of the balance), see and
 * reverse the payments, void it. Each opens a small dialog.
 */
export function InvoiceActions({
  invoice,
  today,
  recordPayment,
  reversePayment,
  voidAction,
  variant = "menu",
}: {
  invoice: Invoice;
  today: string;
  recordPayment: Action;
  reversePayment: Action;
  voidAction: Action;
  variant?: "menu" | "buttons";
}) {
  const t = useTranslations("invoices");
  const [menu, setMenu] = useState<null | "down" | "up">(null);
  const [dialog, setDialog] = useState<null | "payment" | "void">(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = invoice.status === "issued";
  const hasPayments = invoice.payments.length > 0;
  const canVoid = open && invoice.paidCents === 0;

  // The menu closes on Escape or a click elsewhere, like the rest of the app's menus.
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  const toggleMenu = () => {
    if (menu) return setMenu(null);
    const box = trigger.current?.getBoundingClientRect();
    setMenu(box && window.innerHeight - box.bottom < 200 ? "up" : "down");
  };
  const choose = (d: "payment" | "void") => {
    setMenu(null);
    setDialog(d);
  };

  const dialogs = (
    <>
      {dialog === "payment" ? (
        <PaymentDialog
          invoice={invoice}
          today={today}
          recordPayment={recordPayment}
          reversePayment={reversePayment}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "void" ? (
        <VoidDialog number={invoice.number} voidAction={voidAction} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );

  if (variant === "buttons") {
    if (invoice.status === "void") return null;
    return (
      <div className="flex w-full flex-col gap-2">
        {open ? (
          <Button type="button" className="w-full" onClick={() => setDialog("payment")}>
            <CircleDollarSign aria-hidden />
            {t("recordPayment")}
          </Button>
        ) : hasPayments ? (
          <Button type="button" variant="secondary" className="w-full" onClick={() => setDialog("payment")}>
            {t("payments")}
          </Button>
        ) : null}
        {canVoid ? (
          <Button type="button" variant="ghost" className="text-danger w-full" onClick={() => setDialog("void")}>
            {t("void")}
          </Button>
        ) : null}
        {dialogs}
      </div>
    );
  }

  const item = "hover:bg-surface-muted flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm";
  return (
    // Above the row's link, which covers the whole row.
    <div ref={menuRef} className="relative z-10">
      <Button
        ref={trigger}
        type="button"
        size="icon"
        variant="ghost"
        className="text-muted hover:text-text size-9"
        aria-label={t("actionsFor", { number: invoice.number })}
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        onClick={toggleMenu}
      >
        <MoreHorizontal aria-hidden />
      </Button>
      {menu ? (
        <div
          role="menu"
          className={cn(
            "border-border bg-surface shadow-float animate-rise absolute right-0 z-20 flex w-56 flex-col rounded-xl border p-1",
            menu === "up" ? "bottom-full mb-1" : "top-full mt-1",
          )}
        >
          {invoice.open ? (
            invoice.open.external ? (
              <a role="menuitem" href={invoice.open.href} target="_blank" rel="noreferrer" className={item}>
                {t("open")}
              </a>
            ) : (
              <Link role="menuitem" href={invoice.open.href as never} className={item}>
                {t("open")}
              </Link>
            )
          ) : null}
          {open ? (
            <button type="button" role="menuitem" className={item} onClick={() => choose("payment")}>
              {t("recordPayment")}
            </button>
          ) : null}
          {!open && hasPayments ? (
            <button type="button" role="menuitem" className={item} onClick={() => choose("payment")}>
              {t("payments")}
            </button>
          ) : null}
          {canVoid ? (
            <>
              <span aria-hidden className="bg-border mx-2 my-1 h-px" />
              <button type="button" role="menuitem" className={cn(item, "text-danger")} onClick={() => choose("void")}>
                {t("void")}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {dialogs}
    </div>
  );
}

/** A modal over the page: opens as soon as it's shown, closes on Escape, the backdrop or ✕. */
function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("invoices");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="invoice-dialog-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
      className="bg-surface text-text border-border shadow-float m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border p-0 text-left backdrop:bg-black/40 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col gap-5 p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="invoice-dialog-title" className="text-xl font-normal tracking-[-0.01em]">
              {title}
            </h2>
            {description ? <div className="text-muted mt-1 text-sm">{description}</div> : null}
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label={t("close")}
            className="text-muted hover:text-text hover:bg-surface-muted -mt-1 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-full"
          >
            <X className="size-5" strokeWidth={1.5} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function PaymentDialog({
  invoice,
  today,
  recordPayment,
  reversePayment,
  onClose,
}: {
  invoice: Invoice;
  today: string;
  recordPayment: Action;
  reversePayment: Action;
  onClose: () => void;
}) {
  const t = useTranslations("invoices");
  const tl = useTranslations("ledger");
  const locale = useLocale();
  const money = (c: number) => formatMoney(c, invoice.currency, locale);
  const balance = invoice.totalCents - invoice.paidCents;
  // What the last payment came to, for the confirmation (the props refresh with the new balance).
  const [recorded, setRecorded] = useState<number | null>(null);
  const [state, action, pending] = useActionState(async (s: FormState, d: FormData) => {
    const next = await recordPayment(s, d);
    if (next.status === "success") setRecorded(Number(String(d.get("amountCents") ?? "0")));
    return next;
  }, idle);
  // Once a payment is cancelled, the "recorded" note above would be out of date: it goes.
  const [reverseState, reverseAction, reversing] = useActionState(async (s: FormState, d: FormData) => {
    const next = await reversePayment(s, d);
    if (next.status === "success") setRecorded(null);
    return next;
  }, idle);
  const tf = useTranslations("formErrors");
  const [amount, setAmount] = useState(((balance > 0 ? balance : 0) / 100).toFixed(2));
  // After a part payment the amount starts again from what's left.
  const [seenBalance, setSeenBalance] = useState(balance);
  if (seenBalance !== balance) {
    setSeenBalance(balance);
    setAmount(((balance > 0 ? balance : 0) / 100).toFixed(2));
  }
  const day = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(locale === "fr" ? "fr-CA" : "en-CA", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const methodOf = (p: InvoicePayment) => {
    const m = p.labelKey?.startsWith("payment.") ? p.labelKey.slice(8) : null;
    return m && (PAYMENT_METHODS as readonly string[]).includes(m) ? tl(`methods.${m}` as "methods.other") : null;
  };
  const referenceOf = (p: InvoicePayment) => p.description?.split(" · ").slice(1).join(" · ") || null;
  const cents = Math.round(Number(amount.replace(/\s/g, "").replace(",", ".")) * 100);

  return (
    <Modal
      title={invoice.status === "issued" ? t("recordPaymentTitle") : t("payments")}
      description={
        <span className="tabular">
          {invoice.number} · {t("totalShort", { amount: money(invoice.totalCents) })}
          {invoice.paidCents ? ` · ${t("balanceShort", { amount: money(balance) })}` : ""}
        </span>
      }
      onClose={onClose}
    >
      {recorded !== null && state.status === "success" ? (
        <div role="status" className="bg-success/10 flex items-start gap-3 rounded-xl px-4 py-3.5">
          <span className="bg-success/15 text-success flex size-7 shrink-0 items-center justify-center rounded-full">
            <Check className="size-4" aria-hidden />
          </span>
          <p className="text-sm">
            <span className="font-medium">{t("paymentRecorded", { amount: money(recorded) })}</span>{" "}
            <span className="text-muted">
              {balance <= 0 ? t("paidInFull") : t("balanceLeft", { amount: money(balance) })}
            </span>
          </p>
        </div>
      ) : null}

      {invoice.payments.length ? (
        <section aria-label={t("payments")} className="flex flex-col gap-2">
          <FormAlert state={reverseState} />
          <ul className="border-border divide-border divide-y rounded-xl border">
            {invoice.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className={cn("tabular font-medium", p.reversedOn && "text-muted line-through")}>
                    {money(p.amountCents)}
                  </p>
                  <p className="text-muted truncate text-[13px]">
                    {[day(p.occurredOn), methodOf(p), referenceOf(p)].filter(Boolean).join(" · ")}
                    {p.reversedOn ? ` · ${t("reversedOn", { date: day(p.reversedOn) })}` : ""}
                  </p>
                </div>
                {p.reversedOn ? null : (
                  <form action={reverseAction}>
                    <input type="hidden" name="paymentId" value={p.id} />
                    <Button type="submit" size="sm" variant="ghost" disabled={reversing} className="text-muted">
                      <Undo2 aria-hidden />
                      {t("reversePayment")}
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          <p className="text-faint text-xs">{t("reverseHint")}</p>
        </section>
      ) : null}

      {invoice.status === "issued" && balance > 0 ? (
        <form action={action} className="@container flex flex-col gap-4">
          <FormAlert state={state} />
          <input type="hidden" name="amountCents" value={Number.isFinite(cents) ? cents : 0} />
          <Field
            id="payment-amount"
            name="amount"
            label={t("amountReceived")}
            hint={cents > 0 && cents < balance ? t("partialHint", { amount: money(balance - cents) }) : t("fullHint")}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            error={state.status === "error" && state.fields?.amount ? tf("fields.amount") : undefined}
            required
          />
          <div className="grid grid-cols-1 gap-4 @sm:grid-cols-2">
            <Field
              id="payment-date"
              name="paidOn"
              type="date"
              label={t("paidOn")}
              max={today}
              defaultValue={submitted(state, "paidOn", today)}
              required
            />
            <SelectField
              id="payment-method"
              name="method"
              label={t("method")}
              defaultValue={submitted(state, "method", "transfer")}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {tl(`methods.${m}`)}
                </option>
              ))}
            </SelectField>
          </div>
          <Field
            id="payment-reference"
            name="reference"
            label={t("paymentReference")}
            placeholder={t("paymentReferencePlaceholder")}
            defaultValue={submitted(state, "reference")}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? t("recording") : cents > 0 && cents < balance ? t("recordPartial") : t("recordPayment")}
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}

function VoidDialog({ number, voidAction, onClose }: { number: string; voidAction: Action; onClose: () => void }) {
  const t = useTranslations("invoices");
  const [state, action, pending] = useActionState(voidAction, idle);
  return (
    <Modal title={t("voidTitle", { number })} description={t("voidHint")} onClose={onClose}>
      {state.status === "success" ? (
        <p role="status" className="text-sm font-medium">
          {t("voided")}
        </p>
      ) : (
        <form action={action} className="flex flex-col gap-4">
          <FormAlert state={state} />
          <Field
            id="void-reason"
            name="reason"
            label={t("voidReason")}
            autoFocus
            required
            defaultValue={submitted(state, "reason")}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" disabled={pending}>
              <Ban aria-hidden />
              {t("void")}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
