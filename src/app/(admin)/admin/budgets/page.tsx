import { BarChart3, ChevronRight, PieChart } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AddHoursForm, BudgetEditor, CopyBudgetButton } from "@/components/admin/budget-forms";
import { shareOptions } from "@/components/admin/share-options";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { BackLink, DataList, DataRow, DetailList } from "@/components/admin/page-parts";
import { EmptyState } from "@/components/ui/empty-state";
import { DownloadLink } from "@/components/ui/download-link";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatHours, formatMoney } from "@/lib/format";
import { getBudget, listBudgetStatuses } from "@/lib/services/budgets";
import { listHours } from "@/lib/services/ledger";
import { addHoursAction, copyBudgetAction, saveBudgetAction } from "./actions";
import { lang } from "@/lib/locale";
import { StatusBadge } from "@/components/ui/status-badge";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("budgets") };
}

export default async function BudgetsPage({ searchParams }: PageProps<"/admin/budgets">) {
  const viewer = await requireStaff();
  const t = await getTranslations("budgets");
  if (!can(viewer, "finance:read")) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={BarChart3} title={t("noAccessTitle")} body={t("noAccessBody")} />
      </>
    );
  }
  const locale = lang(await getLocale());
  const format = await getFormatter();
  const sp = await searchParams;
  const thisYear = new Date().getFullYear();
  const year = Number(typeof sp.year === "string" ? sp.year : "") || thisYear;
  const shareId = typeof sp.share === "string" ? sp.share : "";

  const [shares, statuses] = await Promise.all([shareOptions(viewer), listBudgetStatuses(db, viewer, year)]);
  const selected = shares.find((s) => s.id === shareId);
  const canWrite = can(viewer, "finance:write");
  const money = (cents: number) => formatMoney(cents, "CAD", locale);

  const counts = { published: 0, draft: 0, none: 0 };
  for (const s of shares) counts[statuses.get(s.id) ?? "none"]++;

  return (
    <>
      {selected ? (
        <div className="mb-3">
          <BackLink href={`/admin/budgets?year=${year}`}>{t("allBudgets")}</BackLink>
        </div>
      ) : null}
      <PageHeader title={t("title")} description={t("subtitle")} />
      <form className="mb-5 flex flex-wrap items-center gap-2">
        <Select
          name="share"
          defaultValue={shareId}
          aria-label={t("share")}
          className="h-9 w-full rounded-md pl-4 text-sm sm:w-96"
        >
          <option value="">{t("chooseShare")}</option>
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
          className="h-9 w-28 rounded-md pl-4 text-sm"
        >
          {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary" size="sm" className="h-9">
          {t("open")}
        </Button>
      </form>

      {!selected ? (
        <>
          <InstrumentStrip className="mb-5 lg:grid-cols-3 [&>:last-child]:col-span-2 lg:[&>:last-child]:col-span-1">
            <Instrument label={t("counts.published")} value={counts.published} />
            <Instrument label={t("counts.draft")} value={counts.draft} />
            <Instrument label={t("counts.none", { year })} value={counts.none} />
          </InstrumentStrip>
          <DataList
            label={t("listLabel", { year })}
            columns="minmax(0,1fr) 11rem 1.5rem"
            head={[{ label: t("share") }, { label: t("statusColumn") }, { label: "" }]}
          >
            {shares.map((s) => {
              const status = statuses.get(s.id);
              return (
                <DataRow key={s.id}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                      <PieChart className="size-4" strokeWidth={1.75} aria-hidden />
                    </span>
                    <Link
                      href={`/admin/budgets?share=${s.id}&year=${year}`}
                      className="min-w-0 text-sm font-medium after:absolute after:inset-0"
                    >
                      {s.label}
                    </Link>
                  </div>
                  <div>
                    {status ? (
                      <StatusBadge kind="budget" status={status} />
                    ) : (
                      <Badge>{t("statuses.none", { year })}</Badge>
                    )}
                  </div>
                  <ChevronRight className="text-faint hidden size-4 shrink-0 md:block" aria-hidden />
                </DataRow>
              );
            })}
          </DataList>
        </>
      ) : (
        <SelectedShare
          shareId={selected.id}
          label={selected.label}
          year={year}
          canWrite={canWrite}
          money={money}
          locale={locale}
          format={format}
          viewer={viewer}
        />
      )}
    </>
  );
}

async function SelectedShare({
  shareId,
  label,
  year,
  canWrite,
  money,
  locale,
  format,
  viewer,
}: {
  shareId: string;
  label: string;
  year: number;
  canWrite: boolean;
  money: (cents: number) => string;
  locale: string;
  format: Awaited<ReturnType<typeof getFormatter>>;
  viewer: Awaited<ReturnType<typeof requireStaff>>;
}) {
  const t = await getTranslations("budgets");
  const [view, hours] = await Promise.all([getBudget(db, viewer, shareId, year), listHours(db, viewer, shareId)]);
  const published = view.budget?.status === "published";
  const rows = view.rows.map((r) => ({
    categoryId: r.categoryId,
    name: locale === "en" ? r.nameEn : r.nameFr,
    plannedCents: r.plannedCents,
    spent: money(r.spentCents),
    remaining: money(r.remainingCents),
    over: r.remainingCents < 0 && r.plannedCents > 0,
  }));

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-5">
      <Card aria-labelledby="budget-title">
        <CardHeader
          id="budget-title"
          title={
            <span className="flex flex-wrap items-center gap-2">
              {t("budgetFor", { year })}
              {view.budget ? (
                <StatusBadge kind="budget" status={view.budget.status} />
              ) : (
                <Badge>{t("statuses.none", { year })}</Badge>
              )}
            </span>
          }
          description={label}
          actions={
            <DownloadLink href={`/admin/statements?share=${shareId}&year=${year}`}>{t("statementPdf")}</DownloadLink>
          }
        />
        <dl className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
          {[
            [t("planned"), view.totals.plannedCents],
            [t("spent"), view.totals.spentCents],
            [t("remaining"), view.totals.plannedCents - view.totals.spentCents],
          ].map(([name, cents]) => (
            <div
              key={name as string}
              className="bg-surface-sunken flex min-w-0 items-baseline justify-between gap-3 rounded-lg px-4 py-2.5 sm:block"
            >
              <dt className="text-muted text-[13px]">{name}</dt>
              <dd className="tabular truncate text-[15px] sm:text-lg">{money(cents as number)}</dd>
            </div>
          ))}
        </dl>
        {canWrite ? (
          <>
            {!view.budget ? (
              <div className="mb-4">
                <CopyBudgetButton action={copyBudgetAction.bind(null, shareId, year)} />
              </div>
            ) : null}
            <BudgetEditor
              key={`${shareId}-${year}`}
              action={saveBudgetAction.bind(null, shareId, year)}
              rows={rows}
              published={published}
            />
          </>
        ) : (
          <DetailList
            items={rows.map((r) => ({
              label: r.name,
              value: <span className="tabular">{money(r.plannedCents)}</span>,
            }))}
          />
        )}
      </Card>

      <Card aria-labelledby="hours-title">
        <CardHeader id="hours-title" title={t("hoursTitle")} />
        <p className="tabular -mt-2 mb-5 text-[28px] leading-9 tracking-[-0.01em]">
          {formatHours(hours.balanceMinutes, locale)}
        </p>
        {canWrite ? <AddHoursForm action={addHoursAction.bind(null, shareId)} /> : null}
        <ol className="divide-border border-border mt-5 divide-y border-t text-sm">
          {hours.entries.slice(0, 12).map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-3 py-2.5 last:pb-0">
              <span className="min-w-0">
                <span className="block truncate">{e.note ?? t(`hoursKinds.${e.kind}`)}</span>
                <span className="text-muted text-[13px]">{format.dateTime(e.createdAt, { dateStyle: "medium" })}</span>
              </span>
              <span className={`tabular shrink-0 ${e.minutes < 0 ? "text-muted" : "text-success"}`}>
                {e.minutes > 0 ? "+" : "−"}
                {formatHours(Math.abs(e.minutes), locale)}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
