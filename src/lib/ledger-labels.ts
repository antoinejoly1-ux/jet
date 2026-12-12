/**
 * Ledger entries the portal writes (an invoice's lines, its taxes, a payment)
 * carry a label key instead of words, so each reader sees them in their own
 * language: staff in French read "Réserve moteur" where an English-speaking
 * owner reads "Engine reserve", from the same append-only row.
 *
 * Keys: `hours.<rate part>`, `expense.<expense category>`, `taxes`,
 * `payment.<method>`. The entry's description then holds only language-free
 * values: the invoice number first, then for a payment its reference.
 */
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

export type LedgerLocale = "fr" | "en";
const MESSAGES = { fr, en } as const;

/** How an owner paid, as finance records it. */
export const PAYMENT_METHODS = ["interac", "transfer", "cheque", "card", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const lineLabelKey = (line: { kind: string; part: string }) =>
  line.kind === "hours" ? `hours.${line.part}` : `expense.${line.part}`;

/** The words for a key, in a language; null for a key this version doesn't know. */
export function ledgerLabel(key: string, locale: LedgerLocale): string | null {
  const m = MESSAGES[locale];
  if (key === "taxes") return m.ledger.taxes;
  const dot = key.indexOf(".");
  const head = key.slice(0, dot);
  const rest = key.slice(dot + 1);
  if (head === "hours") return m.rates.parts[rest as keyof typeof m.rates.parts] ?? null;
  if (head === "expense") {
    const category = m.pilot.form.categories[rest as keyof typeof m.pilot.form.categories];
    return category ? `${category} (${m.invoiceDetail.atCost})` : null;
  }
  if (head === "payment") {
    const method = m.ledger.methods[rest as keyof typeof m.ledger.methods];
    return method ? `${m.ledger.payment} · ${method}` : m.ledger.payment;
  }
  return null;
}

/**
 * An entry's text in the reader's language: « JTA-2026-0047 · Engine reserve »,
 * « JTA-2026-0047 · Payment received · Cheque · 004512 ». Entries people typed
 * (no key) read as they were written.
 */
export function ledgerText(entry: { labelKey?: string | null; description: string | null }, locale: LedgerLocale) {
  const label = entry.labelKey ? ledgerLabel(entry.labelKey, locale) : null;
  if (!label) return entry.description ?? "";
  if (!entry.description) return label;
  const [number, ...rest] = entry.description.split(" · ");
  return [number, label, ...rest].join(" · ");
}

/** The category an owner sees for an entry: its budget category, else what the key says it is. */
export function ledgerCategory(
  entry: { labelKey?: string | null; kind: string; categoryFr: string | null; categoryEn: string | null },
  locale: LedgerLocale,
): string | null {
  const category = locale === "en" ? entry.categoryEn : entry.categoryFr;
  if (category) return category;
  const m = MESSAGES[locale];
  if (entry.labelKey === "taxes") return m.ledger.taxesCategory;
  if (entry.kind === "payment") return m.ledger.payment;
  return null;
}
