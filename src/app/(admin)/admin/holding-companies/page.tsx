import { Building2, ChevronRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DataList, DataRow } from "@/components/admin/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listHoldingCompanies } from "@/lib/services/holding-companies";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("holdingCompanies") };
}

export default async function HoldingCompaniesPage() {
  const viewer = await requireStaff();
  const t = await getTranslations("holdingCompanies");
  const rows = await listHoldingCompanies(db, viewer);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          can(viewer, "owners:write") ? (
            <Button asChild size="sm">
              <Link href="/admin/holding-companies/new">
                <Plus aria-hidden />
                {t("new")}
              </Link>
            </Button>
          ) : null
        }
      />
      {rows.length === 0 ? (
        <EmptyState icon={Building2} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <DataList
          label={t("title")}
          columns="minmax(0,1.6fr) 9rem minmax(0,1fr) 1.5rem"
          head={[
            { label: t("columns.name") },
            { label: t("registrationNumber") },
            { label: t("aircraftTitle") },
            { label: "" },
          ]}
        >
          {rows.map((c) => (
            <DataRow key={c.id}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                  <Building2 className="size-4" strokeWidth={1.75} aria-hidden />
                </span>
                <div className="min-w-0">
                  <Link
                    href={`/admin/holding-companies/${c.id}`}
                    className="block truncate text-sm font-medium after:absolute after:inset-0"
                  >
                    {c.legalName}
                  </Link>
                  {c.registrationNumber || c.email ? (
                    <p className="text-muted truncate text-[13px] md:hidden">
                      {[c.registrationNumber ? t("neq", { number: c.registrationNumber }) : null, c.email]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                  {c.email ? <p className="text-muted hidden truncate text-[13px] md:block">{c.email}</p> : null}
                </div>
              </div>
              <span className="tabular text-muted hidden text-sm md:block">{c.registrationNumber ?? "—"}</span>
              <div className="order-last flex basis-full flex-wrap gap-1.5 pl-12 md:order-none md:basis-auto md:pl-0">
                {c.aircraft.length ? (
                  c.aircraft.map((r) => <Badge key={r}>{r}</Badge>)
                ) : (
                  <span className="text-muted text-sm">{t("noAircraft")}</span>
                )}
              </div>
              <ChevronRight className="text-faint size-4 shrink-0" aria-hidden />
            </DataRow>
          ))}
        </DataList>
      )}
    </>
  );
}
