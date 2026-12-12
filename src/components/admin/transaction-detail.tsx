"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * A ledger entry with nothing to open (entered by hand or imported): its
 * description is a button over the whole row that opens a small sheet with
 * everything known about it. Entries the portal posted link to their invoice instead.
 */
export function TransactionDetail({
  label,
  title,
  amount,
  facts,
  closeLabel,
  openLabel,
}: {
  /** The row's visible text. */
  label: string;
  title: string;
  amount: string;
  facts: { term: string; value: string }[];
  closeLabel: string;
  /** Read out for the row: « Details: … ». */
  openLabel: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // The sheet's words are only in the page while it's open, so the row reads as just its row.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  const close = () => dialog.current?.close();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={openLabel}
        aria-haspopup="dialog"
        className="row-link min-w-0 truncate text-left"
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="transaction-detail-title"
        onClose={() => setOpen(false)}
        className="bg-surface text-text border-border shadow-float m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border p-0 font-normal backdrop:bg-black/40 backdrop:backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        {open ? (
          <div className="flex flex-col gap-5 p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 id="transaction-detail-title" className="text-[17px] leading-6 font-medium text-pretty">
                  {title}
                </h2>
                <p className="tabular mt-1 text-2xl font-normal tracking-[-0.01em]">{amount}</p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label={closeLabel}
                className="text-muted hover:text-text hover:bg-surface-muted -mt-1 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-full"
              >
                <X className="size-5" strokeWidth={1.5} aria-hidden />
              </button>
            </div>
            <dl className="divide-border border-border divide-y border-t text-sm">
              {facts.map((f) => (
                <div key={f.term} className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className="text-muted shrink-0">{f.term}</dt>
                  <dd className="min-w-0 text-right break-words">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
