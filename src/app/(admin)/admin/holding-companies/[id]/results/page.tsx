import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/admin/page-parts";
import { CompanyExpenseForm } from "@/components/billing/company-expense-form";
import { PnlView } from "@/components/billing/pnl-view";
import { YearPicker } from "@/components/billing/year-picker";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DownloadLink } from "@/components/ui/download-link";
import { PageHeader } from "@/components/ui/page-header";
import { can, ForbiddenError } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { NotFoundError } from "@/lib/services/errors";
import { getCompanyPnl, listCompanyExpenses } from "@/lib/services/pnl";
import { zonedDay } from "@/lib/time";
import { addCompanyExpenseAction, reverseCompanyExpenseAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pnl"))("title") };
}

/** The company's results for a year, and what it paid outside the flights. */
export default async function CompanyResultsPage({
  params,
  searchParams,
}: PageProps<"/admin/holding-companies/[id]/results">) {
  const viewer = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const thisYear = Number(zonedDay(new Date()).slice(0, 4));
  const year = Number(typeof sp.year === "string" ? sp.year : thisYear) || thisYear;
  const t = await getTranslations("pnl");
  const format = await getFormatter();
  const [pnl, expenses] = await Promise.all([
    getCompanyPnl(db, viewer, id, year),
    listCompanyExpenses(db, viewer, id, year),
  ]).catch((e) => (e instanceof NotFoundError || e instanceof ForbiddenError ? notFound() : Promise.reject(e)));
  const canWrite = can(viewer, "finance:write");
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });

  return (
    <>
      <div className="mb-3">
        <BackLink href={`/admin/holding-companies/${id}`}>{pnl.company.legalName}</BackLink>
      </div>
      <PageHeader
        title={t("titleYear", { year })}
        description={t("subtitle")}
        actions={
          <>
            <YearPicker year={year} years={[thisYear, thisYear - 1, thisYear - 2]} />
            <DownloadLink href={`/admin/holding-companies/${id}/results/export?year=${year}`}>
              {t("exportCsv")}
            </DownloadLink>
          </>
        }
      />
      <PnlView pnl={pnl} locale={viewer.locale} />

      <div className="mt-8 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5">
        <Card aria-labelledby="expenses-title">
          <CardHeader id="expenses-title" title={t("companyExpenses")} description={t("companyExpensesBody")} />
          {expenses.length === 0 ? (
            <p className="text-muted text-sm">{t("noCompanyExpenses")}</p>
          ) : (
            <ul className="divide-border border-border divide-y border-t">
              {expenses.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p
                      className={e.reversed || e.reversesId ? "text-muted text-sm line-through" : "text-sm font-medium"}
                    >
                      {t(`expenseLines.${e.category}`)}
                      {e.description ? ` · ${e.description}` : ""}
                    </p>
                    <p className="text-muted text-[13px]">
                      {day(e.occurredOn)}
                      {e.reversesId ? ` · ${t("reversal")}` : ""}
                    </p>
                  </div>
                  <span className="tabular text-sm">{formatMoney(e.amountCents, "CAD", viewer.locale)}</span>
                  {canWrite && !e.reversed && !e.reversesId ? (
                    <form action={reverseCompanyExpenseAction.bind(null, id, e.id)}>
                      <Button type="submit" size="sm" variant="ghost">
                        {t("reverse")}
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {canWrite ? (
          <Card aria-labelledby="add-expense-title">
            <CardHeader id="add-expense-title" title={t("addExpenseTitle")} />
            <CompanyExpenseForm action={addCompanyExpenseAction.bind(null, id)} today={zonedDay(new Date())} />
          </Card>
        ) : null}
      </div>
    </>
  );
}
