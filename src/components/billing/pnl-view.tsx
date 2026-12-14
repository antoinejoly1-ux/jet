import { getTranslations } from "next-intl/server";
import { Card, CardHeader } from "@/components/ui/card";
import { StatSummary } from "./stat-summary";
import { Money } from "@/components/ui/money";
import { formatMoney } from "@/lib/format";
import type { getCompanyPnl } from "@/lib/services/pnl";
import { cn } from "@/lib/utils";

type Pnl = Awaited<ReturnType<typeof getCompanyPnl>>;

/**
 * A company's year as a calm statement (Mercury Books): the three figures,
 * then revenue and expenses line by line with their totals and the result,
 * and the maintenance reserves beside it.
 */
export async function PnlView({ pnl, locale }: { pnl: Pnl; locale: string }) {
  const t = await getTranslations("pnl");
  const cad = (c: number) => formatMoney(c, "CAD", locale);
  const positive = pnl.resultCents >= 0;
  const revenue = pnl.revenue.filter((r) => r.cents !== 0 || r.key !== "uploaded");

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <StatSummary
        stats={[
          { label: t("revenue"), value: <Money cents={pnl.revenueCents} locale={locale} /> },
          { label: t("expenses"), value: <Money cents={pnl.expensesCents} locale={locale} /> },
          {
            label: t("result"),
            value: (
              <span className={positive ? "text-success" : "text-danger"}>
                <Money cents={pnl.resultCents} locale={locale} />
              </span>
            ),
            caption: positive ? t("surplus") : t("deficit"),
          },
        ]}
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section
          aria-labelledby="pnl-statement"
          className="bg-surface border-border shadow-card overflow-hidden rounded-xl border"
        >
          <div className="flex items-baseline justify-between gap-3 px-5 pt-5 pb-4 sm:px-6">
            <h2 id="pnl-statement" className="text-[15px] leading-6 font-medium">
              {t("statement")}
            </h2>
            <span className="text-muted tabular text-[13px]">{pnl.year}</span>
          </div>
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{t("statement")}</caption>
            <StatementSection title={t("revenue")} total={cad(pnl.revenueCents)} totalLabel={t("totalRevenue")}>
              {revenue.map((r) => (
                <Line
                  key={r.key}
                  label={
                    r.key === "uploaded" && pnl.uploadedIncludesTaxes
                      ? `${t("revenueLines.uploaded")} ${t("taxesIncluded")}`
                      : t(`revenueLines.${r.key}`)
                  }
                  value={cad(r.cents)}
                />
              ))}
            </StatementSection>
            <StatementSection title={t("expenses")} total={cad(pnl.expensesCents)} totalLabel={t("totalExpenses")}>
              {pnl.expenses.length === 0 ? (
                <tr>
                  <td colSpan={2} className="text-muted px-5 py-3 sm:px-6">
                    {t("noExpenses")}
                  </td>
                </tr>
              ) : (
                pnl.expenses.map((e) => <Line key={e.key} label={t(`expenseLines.${e.key}`)} value={cad(e.cents)} />)
              )}
            </StatementSection>
            <tbody>
              <tr className="bg-surface-sunken border-border border-t">
                <th scope="row" className="px-5 py-4 text-left text-[15px] font-medium sm:px-6">
                  {t("result")}
                  <span className="text-muted ml-2 text-[13px] font-normal">
                    {positive ? t("surplus") : t("deficit")}
                  </span>
                </th>
                <td
                  className={cn(
                    "tabular px-5 py-4 text-right text-[15px] font-medium whitespace-nowrap sm:px-6",
                    positive ? "text-success" : "text-danger",
                  )}
                >
                  {cad(pnl.resultCents)}
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <Card>
          <CardHeader title={t("reservesTitle")} description={t("reservesBody")} className="mb-5" />
          <dl className="divide-border border-border divide-y border-t text-sm">
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-muted">{t("setAside", { year: pnl.year })}</dt>
              <dd className="tabular whitespace-nowrap">{cad(pnl.reserves.setAsideCents)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-muted">{t("spent", { year: pnl.year })}</dt>
              <dd className="tabular whitespace-nowrap">{cad(pnl.reserves.spentCents)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 pt-3">
              <dt className="font-medium">{t("balance")}</dt>
              <dd className="tabular font-medium whitespace-nowrap">{cad(pnl.reserves.balanceCents)}</dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}

/** One block of the statement: a quiet header row, its lines, and its total. */
function StatementSection({
  title,
  total,
  totalLabel,
  children,
}: {
  title: string;
  total: string;
  totalLabel: string;
  children: React.ReactNode;
}) {
  return (
    <tbody>
      <tr className="bg-sidebar border-border border-y">
        <th scope="colgroup" colSpan={2} className="text-muted h-9 px-5 text-left text-[12.5px] font-medium sm:px-6">
          {title}
        </th>
      </tr>
      {children}
      <tr className="border-border border-t">
        <th scope="row" className="px-5 py-3.5 text-left font-medium sm:px-6">
          {totalLabel}
        </th>
        <td className="tabular px-5 py-3.5 text-right font-medium whitespace-nowrap sm:px-6">{total}</td>
      </tr>
    </tbody>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <tr className="border-border hover:bg-surface-sunken border-t transition-colors first:border-t-0">
      <th scope="row" className="px-5 py-3 text-left font-normal sm:px-6">
        {label}
      </th>
      <td className="tabular px-5 py-3 text-right whitespace-nowrap sm:px-6">{value}</td>
    </tr>
  );
}
