import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Db, DbOrTx, Tx } from "@/lib/db";
import { aircraft, files, flightReports, invoices, owners, shares, transactions, user } from "@/lib/db/schema";
import { authorize, can, financeOwnerIds, type Actor } from "@/lib/auth/policy";
import { formatMoney } from "@/lib/format";
import { zonedDay } from "@/lib/time";
import { PAYMENT_METHODS } from "@/lib/ledger-labels";
import { invoiceInput, money, type InvoiceInput } from "@/lib/validation/finance";
import { recordAudit } from "./audit";
import { emit } from "./outbox";
import { ConflictError, NotFoundError } from "./errors";
import { notifyOwnerMembers, sendPendingEmails } from "./owner-notifications";
import { reverseReservesOf } from "./reserves";

/** Payment ledger entries of an invoice net of reversals: what has come in. */
// Qualified by hand: on a single-table select Drizzle writes `invoices.id` as a bare "id", which the
// subquery would read as the payment's own id.
export const paidCentsSql = sql<number>`coalesce((select sum(p.amount_cents) from transactions p
  where p.invoice_id = "invoices"."id" and p.kind = 'payment'), 0)`.mapWith(Number);

const columns = {
  id: invoices.id,
  number: invoices.number,
  issuedOn: invoices.issuedOn,
  dueOn: invoices.dueOn,
  totalCents: invoices.totalCents,
  currency: invoices.currency,
  status: invoices.status,
  voidReason: invoices.voidReason,
  voidedOn: invoices.voidedOn,
  paidOn: invoices.paidOn,
  paymentReference: invoices.paymentReference,
  /** What has come in so far (payments net of reversals). */
  paidCents: paidCentsSql,
  fileId: invoices.fileId,
  fileName: files.originalName,
  /** Set when the portal generated it: it has lines, a detail page and a PDF drawn on demand. */
  holdingCompanyId: invoices.holdingCompanyId,
  shareId: shares.id,
  ownerId: owners.id,
  ownerName: owners.legalName,
  registration: aircraft.registration,
};

const base = (db: Db) =>
  db
    .select(columns)
    .from(invoices)
    .innerJoin(shares, eq(shares.id, invoices.shareId))
    .innerJoin(owners, eq(owners.id, shares.ownerId))
    .innerJoin(aircraft, eq(aircraft.id, shares.aircraftId))
    .leftJoin(files, eq(files.id, invoices.fileId));

type ListOpts = { status?: string; year?: number; q?: string };

/** "overdue" is an issued invoice past its due date, a view of "issued" rather than a status of its own. */
function listFilters(opts: ListOpts, today: string) {
  const filters: SQL[] = [];
  if (opts.status === "issued" || opts.status === "paid" || opts.status === "void")
    filters.push(eq(invoices.status, opts.status));
  if (opts.status === "overdue") filters.push(eq(invoices.status, "issued"), lt(invoices.dueOn, today));
  if (opts.year)
    filters.push(gte(invoices.issuedOn, `${opts.year}-01-01`), lt(invoices.issuedOn, `${opts.year + 1}-01-01`));
  if (opts.q?.trim()) {
    const q = `%${opts.q.trim()}%`;
    filters.push(or(ilike(invoices.number, q), ilike(owners.legalName, q), ilike(aircraft.registration, q))!);
  }
  return filters;
}

/** Every invoice, for the back office (API and CSV). Filter by status, year or a search on number, owner or aircraft. */
export async function listInvoices(db: Db, actor: Actor, opts: ListOpts = {}) {
  authorize(actor, "finance:read");
  const filters = listFilters(opts, zonedDay(new Date()));
  return base(db)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(invoices.issuedOn), desc(invoices.number))
    .limit(500);
}

export const INVOICES_PER_PAGE = 50;

/**
 * One page of the back office's invoices, with what's owed: open invoices
 * (receivable) and those past due, for the same filters.
 */
export async function listInvoicesPage(db: Db, actor: Actor, opts: ListOpts & { page?: number } = {}) {
  authorize(actor, "finance:read");
  const today = zonedDay(new Date());
  const filters = listFilters(opts, today);
  const where = filters.length ? and(...filters) : undefined;
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const [rows, [totals]] = await Promise.all([
    base(db)
      .where(where)
      .orderBy(desc(invoices.issuedOn), desc(invoices.number))
      .limit(INVOICES_PER_PAGE)
      .offset((page - 1) * INVOICES_PER_PAGE),
    db
      .select({
        count: sql<number>`count(*)`.mapWith(Number),
        receivableCents:
          sql<number>`coalesce(sum(${invoices.totalCents} - ${paidCentsSql}) filter (where ${invoices.status} = 'issued'), 0)`.mapWith(
            Number,
          ),
        receivableCount: sql<number>`count(*) filter (where ${invoices.status} = 'issued')`.mapWith(Number),
        overdueCents:
          sql<number>`coalesce(sum(${invoices.totalCents} - ${paidCentsSql}) filter (where ${invoices.status} = 'issued' and ${invoices.dueOn} < ${today}), 0)`.mapWith(
            Number,
          ),
        overdueCount:
          sql<number>`count(*) filter (where ${invoices.status} = 'issued' and ${invoices.dueOn} < ${today})`.mapWith(
            Number,
          ),
      })
      .from(invoices)
      .innerJoin(shares, eq(shares.id, invoices.shareId))
      .innerJoin(owners, eq(owners.id, shares.ownerId))
      .innerJoin(aircraft, eq(aircraft.id, shares.aircraftId))
      .where(where),
  ]);
  const t = totals ?? { count: 0, receivableCents: 0, receivableCount: 0, overdueCents: 0, overdueCount: 0 };
  // The payments of the page's rows, cancelled ones included (they net to zero but stay on record),
  // for finance to see and correct them from the list.
  const withPayments = rows.map((r) => r.id);
  const payments = withPayments.length ? await paymentsOf(db, withPayments) : [];
  return {
    rows: rows.map((r) => ({
      ...r,
      payments: payments.filter((p) => p.invoiceId === r.id),
      state: invoiceState(r),
      overdue: r.status === "issued" && !!r.dueOn && r.dueOn < today,
    })),
    page,
    pages: Math.max(1, Math.ceil(t.count / INVOICES_PER_PAGE)),
    ...t,
  };
}

/** The signed-in owner's own invoices, newest first. */
export async function listOwnerInvoices(db: Db, actor: Actor) {
  const ids = financeOwnerIds(actor);
  if (ids.length === 0) return [];
  authorize(actor, "finance:read", { ownerIds: ids });
  return base(db)
    .where(inArray(shares.ownerId, [...ids]))
    .orderBy(desc(invoices.issuedOn), desc(invoices.number));
}

/**
 * How many invoices are issued and past their due date, for the navigation's badge: every
 * owner's on the admin side (finance), the signed-in person's own on the client side.
 * Zero for anyone who can't see them, rather than an error: the shell asks for everyone.
 */
export async function countOverdueInvoices(db: Db, actor: Actor, side: "client" | "admin"): Promise<number> {
  const overdue = and(eq(invoices.status, "issued"), lt(invoices.dueOn, zonedDay(new Date())));
  if (side === "admin") {
    if (!can(actor, "finance:read")) return 0;
    authorize(actor, "finance:read");
    const [row] = await db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(invoices)
      .where(overdue);
    return row?.n ?? 0;
  }
  const ids = financeOwnerIds(actor);
  if (ids.length === 0 || !can(actor, "finance:read", { ownerIds: ids })) return 0;
  authorize(actor, "finance:read", { ownerIds: ids });
  const [row] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(invoices)
    .innerJoin(shares, eq(shares.id, invoices.shareId))
    .where(and(overdue, inArray(shares.ownerId, [...ids])));
  return row?.n ?? 0;
}

/**
 * Issues an invoice. The owner's logins are notified in the app and by email,
 * and an `invoice.issued` event is queued for connected systems.
 */
export async function createInvoice(db: Db, actor: Actor, raw: InvoiceInput) {
  authorize(actor, "finance:write");
  const input = invoiceInput.parse(raw);

  const { invoice, emails } = await db.transaction(async (tx) => {
    const [share] = await tx
      .select({ id: shares.id, ownerId: shares.ownerId, registration: aircraft.registration })
      .from(shares)
      .innerJoin(aircraft, eq(aircraft.id, shares.aircraftId))
      .where(eq(shares.id, input.shareId));
    if (!share) throw new NotFoundError("share");

    const taken = await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.number, input.number)).limit(1);
    if (taken.length > 0) throw new ConflictError("invoice_number_taken");
    if (input.flightId) {
      // One live invoice per flight: its costs reach the owner's ledger once.
      const [live] = await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(and(eq(invoices.flightId, input.flightId), ne(invoices.status, "void")))
        .limit(1);
      if (live) throw new ConflictError("flight_already_invoiced");
    }
    if (input.fileId) {
      const used = await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(eq(invoices.fileId, input.fileId))
        .limit(1);
      if (used.length > 0) throw new ConflictError("file_already_attached");
    }

    const [invoice] = await tx
      .insert(invoices)
      .values({
        shareId: input.shareId,
        flightId: input.flightId ?? null,
        number: input.number,
        issuedOn: input.issuedOn,
        dueOn: input.dueOn ?? null,
        totalCents: input.total,
        currency: input.currency,
        fileId: input.fileId ?? null,
      })
      .returning();
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "invoice.create",
      entityType: "invoice",
      entityId: invoice.id,
      after: { number: invoice.number, totalCents: invoice.totalCents },
    });
    await emit(tx, "invoice.issued", {
      invoiceId: invoice.id,
      number: invoice.number,
      shareId: invoice.shareId,
      totalCents: invoice.totalCents,
      currency: invoice.currency,
      issuedOn: invoice.issuedOn,
    });

    const emails = await notifyOwnerMembers(
      tx,
      share.ownerId,
      "invoice.issued",
      {
        number: invoice.number,
        amount: String(invoice.totalCents),
        amountCurrency: invoice.currency,
        aircraft: share.registration,
      },
      {
        template: "invoiceIssued",
        path: "/invoices",
        vars: (locale) => ({
          number: invoice.number,
          amount: formatMoney(invoice.totalCents, invoice.currency, locale),
          aircraft: share.registration,
        }),
      },
    );
    return { invoice, emails };
  });

  await sendPendingEmails(db, emails);
  return invoice;
}

/**
 * Where an invoice stands for the people reading it: "partial" is an issued
 * invoice with some money in, a view of "issued" (like overdue) rather than a status.
 */
export function invoiceState(i: { status: "issued" | "paid" | "void"; paidCents: number }) {
  return i.status === "issued" && i.paidCents > 0 ? ("partial" as const) : i.status;
}

export const paymentInput = z.object({
  amount: money.refine((c) => c > 0, { message: "invalid_amount" }),
  paidOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  method: z.enum(PAYMENT_METHODS).default("transfer"),
  reference: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => v || null),
});
export type PaymentInput = z.input<typeof paymentInput>;

/** An invoice's payments, oldest first, each with whether it was reversed (and the reversals themselves left out). */
export async function listInvoicePayments(db: DbOrTx, invoiceId: string) {
  return paymentsOf(db, [invoiceId]);
}

function paymentsOf(db: DbOrTx, invoiceIds: string[]) {
  const reversal = alias(transactions, "reversal");
  return db
    .select({
      id: transactions.id,
      invoiceId: transactions.invoiceId,
      occurredOn: transactions.occurredOn,
      amountCents: transactions.amountCents,
      labelKey: transactions.labelKey,
      description: transactions.description,
      reversedOn: reversal.occurredOn,
      createdByName: user.name,
    })
    .from(transactions)
    .leftJoin(reversal, eq(reversal.reversesId, transactions.id))
    .leftJoin(user, eq(user.id, transactions.createdByUserId))
    .where(
      and(
        inArray(transactions.invoiceId, invoiceIds),
        eq(transactions.kind, "payment"),
        isNull(transactions.reversesId),
      ),
    )
    .orderBy(asc(transactions.occurredOn), asc(transactions.createdAt));
}

/**
 * The invoice's status follows its payments: paid once they cover the total, back to issued when they
 * no longer do. A void invoice stays void. Called after any payment entry is added or reversed.
 */
export async function settleInvoice(tx: Tx, invoiceId: string) {
  const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for("update");
  if (!invoice || invoice.status === "void") return null;
  return settle(tx, invoice);
}

async function settle(tx: Tx, invoice: typeof invoices.$inferSelect) {
  const [{ paid } = { paid: 0 }] = await tx
    .select({ paid: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(Number) })
    .from(transactions)
    .where(and(eq(transactions.invoiceId, invoice.id), eq(transactions.kind, "payment")));
  const reversal = alias(transactions, "reversal");
  const [last] = await tx
    .select({ occurredOn: transactions.occurredOn, description: transactions.description })
    .from(transactions)
    .leftJoin(reversal, eq(reversal.reversesId, transactions.id))
    .where(
      and(
        eq(transactions.invoiceId, invoice.id),
        eq(transactions.kind, "payment"),
        isNull(transactions.reversesId),
        isNull(reversal.id),
      ),
    )
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(1);
  const fullyPaid = paid >= invoice.totalCents;
  const reference = last?.description?.split(" · ").slice(1).join(" · ") || null;
  await tx
    .update(invoices)
    .set(
      fullyPaid
        ? { status: "paid", paidOn: last?.occurredOn ?? null, paymentReference: reference }
        : { status: "issued", paidOn: null, paymentReference: null },
    )
    .where(eq(invoices.id, invoice.id));
  return { paidCents: paid, fullyPaid };
}

/**
 * Records money received on an invoice: a `payment` entry in the owner's
 * ledger (the amount, the day it came in, how, and a reference). A part
 * payment leaves the invoice open with its balance; once the payments cover
 * the total it is paid. The owner is told in the app.
 */
export async function recordPayment(db: Db, actor: Actor, id: string, raw: PaymentInput, now = new Date()) {
  authorize(actor, "finance:write");
  const input = paymentInput.parse(raw);
  const today = zonedDay(now);
  const paidOn = input.paidOn ?? today;
  if (paidOn > today) throw new ConflictError("paid_in_future");
  const { emails, result } = await db.transaction(async (tx) => {
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, id)).for("update");
    if (!invoice) throw new NotFoundError("invoice");
    if (invoice.status !== "issued") throw new ConflictError("invoice_not_open");
    const [{ paid } = { paid: 0 }] = await tx
      .select({ paid: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(Number) })
      .from(transactions)
      .where(and(eq(transactions.invoiceId, id), eq(transactions.kind, "payment")));
    if (input.amount > invoice.totalCents - paid) throw new ConflictError("payment_over_balance");
    const [entry] = await tx
      .insert(transactions)
      .values({
        shareId: invoice.shareId,
        occurredOn: paidOn,
        kind: "payment",
        amountCents: input.amount,
        currency: invoice.currency,
        invoiceId: id,
        labelKey: `payment.${input.method}`,
        description: input.reference ? `${invoice.number} · ${input.reference}` : invoice.number,
        createdByUserId: actor.id,
      })
      .returning();
    const result = await settle(tx, invoice);
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "invoice.payment",
      entityType: "invoice",
      entityId: id,
      after: {
        transactionId: entry!.id,
        amountCents: input.amount,
        paidOn,
        method: input.method,
        reference: input.reference,
      },
    });
    await emit(tx, "transaction.created", {
      transactionId: entry!.id,
      shareId: entry!.shareId,
      occurredOn: entry!.occurredOn,
      kind: entry!.kind,
      amountCents: entry!.amountCents,
      currency: entry!.currency,
      categoryId: null,
      reversesId: null,
    });
    if (result.fullyPaid) await emit(tx, "invoice.paid", { invoiceId: id, number: invoice.number });
    const [share] = await tx.select({ ownerId: shares.ownerId }).from(shares).where(eq(shares.id, invoice.shareId));
    const emails = await notifyOwnerMembers(
      tx,
      share!.ownerId,
      "invoice.payment_received",
      (locale) => ({
        number: invoice.number,
        amount: formatMoney(input.amount, invoice.currency, locale),
        balance: formatMoney(invoice.totalCents - result.paidCents, invoice.currency, locale),
        invoiceId: id,
      }),
      { template: "invoicePaymentReceived", path: `/invoices/${id}` },
    );
    return { emails, result: { entry: entry!, ...result } };
  });
  await sendPendingEmails(db, emails);
  return result;
}

/** Records the whole balance as paid in one payment: the day it came in (today unless told otherwise). */
export async function markInvoicePaid(
  db: Db,
  actor: Actor,
  id: string,
  raw: { paidOn?: string; reference?: string; method?: PaymentInput["method"] } = {},
  now = new Date(),
) {
  authorize(actor, "finance:write");
  const [row] = await db
    .select({ status: invoices.status, totalCents: invoices.totalCents, paidCents: paidCentsSql })
    .from(invoices)
    .where(eq(invoices.id, id));
  if (!row) throw new NotFoundError("invoice");
  if (row.status !== "issued") throw new ConflictError("invoice_not_open");
  const balance = row.totalCents - row.paidCents;
  return recordPayment(db, actor, id, { ...raw, amount: (balance / 100).toFixed(2) }, now);
}

/**
 * Undoes a payment recorded by mistake: the ledger is append-only, so a
 * reversing entry cancels it (dated today) and the invoice reopens if the
 * rest no longer covers it.
 */
export async function reversePayment(db: Db, actor: Actor, invoiceId: string, paymentId: string, now = new Date()) {
  authorize(actor, "finance:write");
  return db.transaction(async (tx) => {
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for("update");
    if (!invoice) throw new NotFoundError("invoice");
    const [payment] = await tx
      .select()
      .from(transactions)
      .where(
        and(eq(transactions.id, paymentId), eq(transactions.invoiceId, invoiceId), eq(transactions.kind, "payment")),
      )
      .for("update");
    if (!payment) throw new NotFoundError("payment");
    if (payment.reversesId) throw new ConflictError("cannot_reverse_a_reversal");
    const [already] = await tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.reversesId, paymentId))
      .limit(1);
    if (already) throw new ConflictError("already_reversed");
    const [row] = await tx
      .insert(transactions)
      .values({
        shareId: payment.shareId,
        occurredOn: zonedDay(now),
        kind: "payment",
        amountCents: -payment.amountCents,
        currency: payment.currency,
        invoiceId,
        labelKey: payment.labelKey,
        description: payment.description,
        reversesId: payment.id,
        createdByUserId: actor.id,
      })
      .returning();
    const result = await settle(tx, invoice);
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "invoice.payment_reverse",
      entityType: "invoice",
      entityId: invoiceId,
      before: { paymentId, amountCents: payment.amountCents },
      after: { reversalId: row!.id, paidCents: result.paidCents },
    });
    await emit(tx, "transaction.created", {
      transactionId: row!.id,
      shareId: row!.shareId,
      occurredOn: row!.occurredOn,
      kind: row!.kind,
      amountCents: row!.amountCents,
      currency: row!.currency,
      categoryId: null,
      reversesId: payment.id,
    });
    return { reversal: row!, ...result };
  });
}

/**
 * Voids an issued invoice. It stays visible, with the reason and the day;
 * invoices are never deleted. A paid invoice can't be voided (the money came
 * in: that's a refund or a credit, not a void). A generated one hands back its
 * reserves and can be reissued; every reversing entry is dated the void day.
 */
export async function voidInvoice(db: Db, actor: Actor, id: string, reason: string, now = new Date()) {
  authorize(actor, "finance:write");
  const text = reason.trim();
  if (text.length < 3) throw new ConflictError("void_reason_required");
  const voidedOn = zonedDay(now);
  await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: invoices.status })
      .from(invoices)
      .where(eq(invoices.id, id))
      .for("update");
    if (!current) throw new NotFoundError("invoice");
    if (current.status === "paid") throw new ConflictError("invoice_paid");
    const [{ paid } = { paid: 0 }] = await tx
      .select({ paid: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(Number) })
      .from(transactions)
      .where(and(eq(transactions.invoiceId, id), eq(transactions.kind, "payment")));
    // Money already came in: reverse the payments first (or treat it as a refund), then void.
    if (paid !== 0) throw new ConflictError("invoice_has_payments");
    if (current.status === "void") throw new ConflictError("invoice_already_void");
    const [row] = await tx
      .update(invoices)
      .set({ status: "void", voidReason: text, voidedOn })
      .where(eq(invoices.id, id))
      .returning({ id: invoices.id, number: invoices.number, generated: invoices.holdingCompanyId });
    if (row!.generated) {
      // A generated invoice wrote the owner's ledger and the reserves: both get opposite entries,
      // and its flight goes back to "to invoice".
      const entries = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.invoiceId, id), isNull(transactions.reversesId), ne(transactions.kind, "payment")));
      if (entries.length)
        await tx.insert(transactions).values(
          entries.map((e) => ({
            shareId: e.shareId,
            occurredOn: voidedOn,
            categoryId: e.categoryId,
            kind: e.kind,
            amountCents: -e.amountCents,
            currency: e.currency,
            description: e.description,
            labelKey: e.labelKey,
            invoiceId: id,
            reversesId: e.id,
            createdByUserId: actor.id,
          })),
        );
      await reverseReservesOf(tx, id, actor.id, text, voidedOn);
      await tx.update(flightReports).set({ invoiceId: null }).where(eq(flightReports.invoiceId, id));
    }
    await emit(tx, "invoice.voided", { invoiceId: id, number: row!.number, reason: text });
    await recordAudit(tx, {
      actorUserId: actor.id,
      action: "invoice.void",
      entityType: "invoice",
      entityId: id,
      after: { reason: text, voidedOn },
    });
  });
}

/** Shares that can be invoiced, labelled "C-GJTA · Jean Tremblay (25%)", for pickers. */
export async function listShareOptions(db: Db, actor: Actor) {
  authorize(actor, "finance:read");
  return db
    .select({
      id: shares.id,
      registration: aircraft.registration,
      ownerName: owners.legalName,
      percentageBp: shares.percentageBp,
      ended: shares.endsOn,
    })
    .from(shares)
    .innerJoin(aircraft, eq(aircraft.id, shares.aircraftId))
    .innerJoin(owners, eq(owners.id, shares.ownerId))
    .where(and(isNull(aircraft.deletedAt), isNull(owners.deletedAt)))
    .orderBy(aircraft.registration, owners.legalName);
}
