import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { shareOptions } from "@/components/admin/share-options";
import { AddTransactionForm, ReverseButton } from "@/components/admin/transaction-forms";
import { TransactionDetail } from "@/components/admin/transaction-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DownloadLink } from "@/components/ui/download-link";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPills } from "@/components/ui/filter-pills";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { TableCard } from "@/components/ui/table";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ledgerCategory, ledgerText } from "@/lib/ledger-labels";
import { formatMoney } from "@/lib/format";
import { lang } from "@/lib/locale";
import { ledgerTotals, listCategories, listTransactions, TRANSACTIONS_SHOWN } from "@/lib/services/ledger";
import { cn } from "@/lib/utils";
import { addTransactionAction, reverseTransactionAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("transactions") };
}

const KINDS = ["cost", "revenue", "payment"] as const;

/**
 * The ledger as Mercury lists transactions: the year's totals in cards, kind
 * pills and filters, then one clean row per entry with its amount on the right.
 * Rows stay list items: entries are found and reversed by their text.
 */
export default async function TransactionsPage({ searchParams }: PageProps<"/admin/transactions">) {
  const viewer = await requireStaff();
  const t = await getTranslations("transactions");
  if (!can(viewer, "finance:read")) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={ClipboardList} title={t("noAccessTitle")} body={t("noAccessBody")} />
      </>
    );
  }
  const locale = lang(await getLocale());
  const format = await getFormatter();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const shareId = str("share");
  const kind = (KINDS as readonly string[]).includes(str("kind")) ? str("kind") : "";
  const thisYear = new Date().getFullYear();
  const year = Number(str("year")) || thisYear;

  const [rows, totals, shares, categories] = await Promise.all([
    listTransactions(db, viewer, { shareId: shareId || undefined, year, kind }),
    ledgerTotals(db, viewer, { shareId: shareId || undefined, year, kind }),
    shareOptions(viewer, { includeEnded: true }),
    listCategories(db),
  ]);
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });
  const canWrite = can(viewer, "finance:write");
  const truncated = rows.length >= TRANSACTIONS_SHOWN;
  const scope = shareId ? (shares.find((s) => s.id === shareId)?.label ?? "") : t("allShares");
  const query = (patch: Record<string, string>) => {
    const params = new URLSearchParams({
      ...(shareId ? { share: shareId } : {}),
      ...(year !== thisYear ? { year: String(year) } : {}),
      ...(kind ? { kind } : {}),
      ...patch,
    });
    for (const [k, v] of [...params.entries()]) if (!v) params.delete(k);
    const s = params.toString();
    return `/admin/transactions${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <DownloadLink
            href={`/admin/transactions/export?${new URLSearchParams({ year: String(year), ...(shareId ? { share: shareId } : {}), ...(kind ? { kind } : {}) })}`}
          >
            {t("exportCsv")}
          </DownloadLink>
        }
      />

      <InstrumentStrip className="mb-8 max-[399px]:grid-cols-1">
        {KINDS.map((k) => (
          <Instrument
            key={k}
            label={t(`totals.${k}`, { year })}
            value={<Money cents={totals[k].cents} locale={locale} />}
            caption={t("totals.count", { count: totals[k].count })}
          />
        ))}
        <Instrument
          label={t("totals.entries")}
          value={format.number(rows.length)}
          caption={<span className="block truncate">{truncated ? t("totals.truncated") : scope}</span>}
        />
      </InstrumentStrip>

      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <FilterPills
          label={t("kind")}
          items={[
            { href: query({ kind: "" }), label: t("allKinds"), active: !kind },
            ...KINDS.map((k) => ({ href: query({ kind: k }), label: t(`kinds.${k}`), active: kind === k })),
          ]}
        />
        <form className="flex flex-wrap items-center gap-2">
          {kind ? <input type="hidden" name="kind" value={kind} /> : null}
          <Select
            name="share"
            defaultValue={shareId}
            aria-label={t("share")}
            className="h-8 min-w-0 basis-full rounded-md pl-3.5 text-base sm:w-64 sm:flex-none sm:basis-auto sm:text-[13px]"
          >
            <option value="">{t("allShares")}</option>
            {shares.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
          <Select
            name="year"
            defaultValue={String(year)}
            aria-label={t("year")}
            className="h-8 flex-1 rounded-md pl-3.5 text-base sm:w-[108px] sm:flex-none sm:text-[13px]"
          >
            {[thisYear, thisYear - 1, thisYear - 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
          <Button type="submit" variant="secondary" size="sm">
            {t("filter")}
          </Button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          {truncated ? <p className="text-muted text-[13px]">{t("truncated", { count: TRANSACTIONS_SHOWN })}</p> : null}

          {rows.length === 0 ? (
            <EmptyState icon={ClipboardList} title={t("emptyTitle")} body={t("emptyBody")} />
          ) : (
            <TableCard className="overflow-x-visible">
              <div
                aria-hidden
                className="bg-sidebar border-border text-muted hidden h-10 grid-cols-[96px_minmax(0,1fr)_minmax(0,0.8fr)_120px_112px] items-center gap-4 rounded-t-xl border-b px-5 text-[12.5px] font-medium md:grid"
              >
                <span>{t("date")}</span>
                <span>{t("description")}</span>
                <span>{t("share")}</span>
                <span className="text-right">{t("amount")}</span>
                <span />
              </div>
              <ul className="divide-border divide-y">
                {rows.map((r) => {
                  const category = ledgerCategory(r, lang(locale));
                  const label = ledgerText(r, lang(locale)) || category || t(`kinds.${r.kind}`);
                  const amount = formatMoney(r.amountCents, r.currency, locale);
                  return (
                    <li
                      key={r.id}
                      className="hover:bg-surface-sunken relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors last:rounded-b-xl md:grid-cols-[96px_minmax(0,1fr)_minmax(0,0.8fr)_120px_112px] md:px-5"
                    >
                      <span className="text-muted tabular hidden text-[13px] md:block">{day(r.occurredOn)}</span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                          {/* The whole row opens where the entry came from: its invoice, else its details. */}
                          {r.invoiceId ? (
                            <Link
                              href={`/admin/invoices/${r.invoiceId}`}
                              aria-label={t("openInvoice", { label, number: r.invoiceNumber ?? "" })}
                              className="row-link min-w-0 truncate"
                            >
                              {label}
                            </Link>
                          ) : (
                            <TransactionDetail
                              label={label}
                              title={label}
                              amount={amount}
                              openLabel={t("openDetails", { label })}
                              closeLabel={t("closeDetails")}
                              facts={[
                                { term: t("date"), value: day(r.occurredOn) },
                                { term: t("kind"), value: t(`kinds.${r.kind}`) },
                                ...(category ? [{ term: t("category"), value: category }] : []),
                                { term: t("share"), value: `${r.registration} · ${r.ownerName}` },
                                {
                                  term: t("detail.source"),
                                  value:
                                    r.source === "import"
                                      ? r.externalId
                                        ? t("detail.importedRef", { ref: r.externalId })
                                        : t("imported")
                                      : t("detail.manual"),
                                },
                                ...(r.createdByName ? [{ term: t("detail.by"), value: r.createdByName }] : []),
                                ...(r.reversesId || r.reversedById
                                  ? [{ term: t("detail.status"), value: t(r.reversesId ? "reversal" : "reversed") }]
                                  : []),
                              ]}
                            />
                          )}
                          {r.source === "import" ? <Badge>{t("imported")}</Badge> : null}
                          {r.reversesId ? <Badge tone="warning">{t("reversal")}</Badge> : null}
                          {r.reversedById ? <Badge>{t("reversed")}</Badge> : null}
                        </div>
                        <p className="text-muted mt-0.5 truncate text-[13px]">
                          <span className="md:hidden">{day(r.occurredOn)} · </span>
                          {t(`kinds.${r.kind}`)}
                          {category ? ` · ${category}` : ""}
                          <span className="md:hidden">
                            {" "}
                            · {r.registration} · {r.ownerName}
                          </span>
                        </p>
                      </div>
                      <p className="text-muted hidden min-w-0 text-[13px] md:block">
                        <span className="text-text block font-medium">{r.registration}</span>
                        <span className="block truncate">{r.ownerName}</span>
                      </p>
                      <span
                        className={cn(
                          "tabular text-right text-sm font-medium whitespace-nowrap",
                          r.amountCents < 0 && "text-muted",
                          r.reversedById && "text-faint line-through",
                        )}
                      >
                        {amount}
                      </span>
                      {canWrite && !r.reversesId && !r.reversedById ? (
                        <div className="[&>button]:text-muted [&>button:hover]:text-text pointer-events-none relative z-10 col-span-2 -my-1 flex justify-end has-[form]:justify-start md:col-span-1 md:has-[form]:col-span-5 md:has-[form]:justify-end [&>*]:pointer-events-auto">
                          <ReverseButton action={reverseTransactionAction.bind(null, r.id)} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </TableCard>
          )}
        </div>
        {canWrite ? (
          <Card className="order-first self-start xl:sticky xl:top-24 xl:order-none">
            <CardHeader title={t("newEntry")} description={t("ledgerRule")} />
            <AddTransactionForm
              action={addTransactionAction}
              shares={shares}
              defaultShareId={shareId || undefined}
              categories={categories.map((c) => ({ id: c.id, label: locale === "en" ? c.nameEn : c.nameFr }))}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}
