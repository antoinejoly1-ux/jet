import { Building2, ChartColumn, ChevronRight, Pencil, Plane } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArchiveForm } from "@/components/admin/archive-form";
import { History } from "@/components/admin/history";
import { Button } from "@/components/ui/button";
import { DetailHeader, DetailList } from "@/components/admin/page-parts";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/services/errors";
import { getHoldingCompany } from "@/lib/services/holding-companies";
import {
  addManagerAction,
  archiveHoldingCompanyAction,
  removeManagerAction,
  saveBillingProfileAction,
} from "../actions";
import { AddManagerForm, BillingProfileForm } from "@/components/billing/billing-profile-form";
import { defaultPrefix, listManagers } from "@/lib/services/billing";

export async function generateMetadata({ params }: PageProps<"/admin/holding-companies/[id]">): Promise<Metadata> {
  const { id } = await params;
  const viewer = await requireStaff();
  const detail = await getHoldingCompany(db, viewer, id).catch(() => null);
  return { title: detail?.company.legalName ?? "" };
}

export default async function HoldingCompanyPage({ params }: PageProps<"/admin/holding-companies/[id]">) {
  const viewer = await requireStaff();
  const { id } = await params;
  const t = await getTranslations("holdingCompanies");
  const format = await getFormatter();
  const { company, aircraft, shareholders, history } = await getHoldingCompany(db, viewer, id).catch((e) =>
    e instanceof NotFoundError ? notFound() : Promise.reject(e),
  );
  const canWrite = can(viewer, "owners:write");
  const canBill = can(viewer, "finance:write");
  const tb = await getTranslations("billingProfile");
  const managers = await listManagers(db, viewer, company.id);

  const pct = (bp: number) => format.number(bp / 10000, { style: "percent", maximumFractionDigits: 2 });

  return (
    <>
      <DetailHeader
        back={{ href: "/admin/holding-companies", label: t("title") }}
        media={
          <span className="bg-surface-muted text-muted flex size-14 shrink-0 items-center justify-center rounded-full sm:size-16">
            <Building2 className="size-6" strokeWidth={1.5} aria-hidden />
          </span>
        }
        title={company.legalName}
        badges={<Badge>{t("aircraftCount", { count: aircraft.length })}</Badge>}
        meta={
          company.registrationNumber || company.email ? (
            <>
              {company.registrationNumber ? <span>{t("neq", { number: company.registrationNumber })}</span> : null}
              {company.registrationNumber && company.email ? <span aria-hidden> · </span> : null}
              {company.email ? <span>{company.email}</span> : null}
            </>
          ) : undefined
        }
        actions={
          <>
            {can(viewer, "finance:read") ? (
              <Button asChild variant="secondary">
                <Link href={`/admin/holding-companies/${company.id}/results`}>
                  <ChartColumn aria-hidden />
                  {tb("results")}
                </Link>
              </Button>
            ) : null}
            {canWrite ? (
              <Button asChild>
                <Link href={`/admin/holding-companies/${company.id}/edit`}>
                  <Pencil aria-hidden />
                  {t("edit")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          <Card aria-labelledby="aircraft-title">
            <CardHeader id="aircraft-title" title={t("aircraftTitle")} description={t("aircraftHint")} />
            {aircraft.length === 0 ? (
              <p className="text-muted text-sm">{t("noAircraftBody")}</p>
            ) : (
              <ul className="divide-border border-border divide-y border-t">
                {aircraft.map((a) => (
                  <li key={a.id} className="relative flex items-center gap-3 py-3 last:pb-0">
                    <span className="bg-surface-muted text-muted flex size-9 shrink-0 items-center justify-center rounded-full">
                      <Plane className="size-4" strokeWidth={1.75} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/aircraft/${a.id}`}
                        className="text-sm font-medium after:absolute after:inset-0 hover:underline"
                      >
                        {a.registration}
                      </Link>
                      <p className="text-muted truncate text-[13px]">{a.model}</p>
                    </div>
                    <ChevronRight className="text-faint size-4 shrink-0" aria-hidden />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card aria-labelledby="shareholders-title">
            <CardHeader id="shareholders-title" title={t("shareholders")} />
            {shareholders.length === 0 ? (
              <p className="text-muted text-sm">{t("noShareholders")}</p>
            ) : (
              <ul className="divide-border border-border divide-y border-t">
                {shareholders.map((s) => (
                  <li key={s.shareId} className="flex items-center gap-3 py-3 last:pb-0">
                    <Avatar name={s.ownerName} image={null} className="size-9 text-xs" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/admin/owners/${s.ownerId}`} className="text-sm font-medium hover:underline">
                        {s.ownerName}
                      </Link>
                      <p className="text-muted truncate text-[13px]">{s.registration}</p>
                    </div>
                    <span className="tabular text-[15px]">{pct(s.percentageBp)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card id="billing" aria-labelledby="billing-title" className="scroll-mt-24">
            <CardHeader id="billing-title" title={tb("title")} description={tb("body")} />
            {canBill ? (
              <BillingProfileForm
                action={saveBillingProfileAction.bind(null, company.id)}
                profile={company}
                suggestedPrefix={defaultPrefix(company.legalName)}
              />
            ) : (
              <DetailList
                items={[
                  { label: tb("gstNumber"), value: company.gstNumber ?? tb("notRegistered") },
                  { label: tb("qstNumber"), value: company.qstNumber ?? tb("notRegistered") },
                ]}
              />
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          <Card aria-labelledby="contact-title">
            <CardHeader id="contact-title" title={t("contact")} />
            <DetailList
              items={[
                { label: t("email"), value: <span className="break-all">{company.email ?? "—"}</span> },
                { label: t("phone"), value: company.phone ?? "—" },
              ]}
            />
            {company.notes ? (
              <div className="border-border mt-4 border-t pt-4">
                <p className="text-muted mb-1 text-[13px]">{t("notes")}</p>
                <p className="text-sm whitespace-pre-line">{company.notes}</p>
              </div>
            ) : null}
          </Card>

          <Card aria-labelledby="managers-title">
            <CardHeader id="managers-title" title={tb("managersTitle")} description={tb("managersBody")} />
            {managers.length ? (
              <ul className="divide-border border-border mb-4 divide-y border-y">
                {managers.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-2.5">
                    <Avatar name={m.name} image={null} className="size-8 text-[11px]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{m.name}</p>
                      <p className="text-muted truncate text-[13px]">{m.email}</p>
                    </div>
                    {canBill ? (
                      <form action={removeManagerAction.bind(null, company.id, m.id)}>
                        <Button
                          type="submit"
                          size="sm"
                          variant="ghost"
                          aria-label={tb("removeManager", { name: m.name })}
                        >
                          {tb("remove")}
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted mb-4 text-sm">{tb("noManagers")}</p>
            )}
            {canBill ? <AddManagerForm action={addManagerAction.bind(null, company.id)} /> : null}
          </Card>

          <Card aria-labelledby="history-title">
            <CardHeader id="history-title" title={t("history")} />
            <History entries={history} />
          </Card>

          {canWrite ? (
            <Card aria-labelledby="archive-title">
              <CardHeader id="archive-title" title={t("archiveTitle")} description={t("archiveBody")} />
              <ArchiveForm
                action={archiveHoldingCompanyAction.bind(null, company.id)}
                label={t("archive")}
                question={t("archiveConfirm")}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
