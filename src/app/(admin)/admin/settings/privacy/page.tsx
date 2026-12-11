import { ChevronRight, Inbox, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { CloseRequestForm, IncidentForm, IncidentReportingForm } from "@/components/admin/privacy-forms";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { Instrument, InstrumentStrip } from "@/components/ui/instrument";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listIncidents, listPrivacyRequests, RESPONSE_DAYS } from "@/lib/services/privacy";
import { closeRequestAction, incidentReportingAction, recordIncidentAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("privacyAdmin"))("title") };
}

const DAY = 86_400_000;

export default async function PrivacyAdminPage() {
  const viewer = await requireStaff();
  if (!can(viewer, "team:manage")) redirect("/admin/settings");
  const t = await getTranslations("privacyAdmin");
  const ta = await getTranslations("account");
  const format = await getFormatter();
  const [{ open, closed }, incidents] = await Promise.all([listPrivacyRequests(db, viewer), listIncidents(db, viewer)]);
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });
  // A fixed "now" for the whole render keeps the deadline math pure.
  const now = Date.parse(new Date().toISOString());
  const nextDue = open.length
    ? Math.min(...open.map((r) => Math.ceil((r.createdAt.getTime() + RESPONSE_DAYS * DAY - now) / DAY)))
    : null;
  const toReport = incidents.filter((i) => i.severity === "serious" && !i.reportedToCaiOn).length;

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <InstrumentStrip className="mb-6 lg:grid-cols-3">
        <Instrument
          label={t("stats.open")}
          value={open.length}
          caption={nextDue != null ? t("daysLeft", { count: Math.max(0, nextDue) }) : t("noOpenRequests")}
        />
        <Instrument label={t("stats.closed")} value={closed.length} caption={t("stats.closedCaption")} />
        <Instrument
          label={t("stats.incidents")}
          value={incidents.length}
          caption={toReport ? t("stats.toReport", { count: toReport }) : t("stats.nothingToReport")}
        />
      </InstrumentStrip>
      <div className="flex flex-col gap-6">
        <section
          aria-labelledby="requests-title"
          className="bg-surface border-border shadow-card overflow-hidden rounded-xl border"
        >
          <div className="flex items-center gap-3 px-5 py-4 sm:px-6">
            <span className="bg-surface-muted text-muted flex size-8 shrink-0 items-center justify-center rounded-full">
              <Inbox className="size-4" strokeWidth={1.75} aria-hidden />
            </span>
            <h2 id="requests-title" className="text-[15px] font-medium">
              {t("requestsTitle")}
            </h2>
            <span className="text-faint tabular text-[13px]">{open.length}</span>
          </div>
          {open.length === 0 ? (
            <p className="text-muted border-border border-t px-5 py-4 text-sm sm:px-6">{t("noOpenRequests")}</p>
          ) : (
            <ul className="border-border divide-border divide-y border-t">
              {open.map((r) => {
                const daysLeft = Math.ceil((r.createdAt.getTime() + RESPONSE_DAYS * DAY - now) / DAY);
                return (
                  <li key={r.id} className="flex flex-col gap-1 px-5 py-4 sm:px-6">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{ta(`privacyKinds.${r.kind}`)}</span>
                      <Badge tone={daysLeft <= 5 ? "danger" : "warning"}>{t("daysLeft", { count: daysLeft })}</Badge>
                    </p>
                    <p className="text-muted text-[13px]">
                      {r.email} · {format.dateTime(r.createdAt, { dateStyle: "medium" })}
                    </p>
                    {r.details ? (
                      <p className="bg-surface-sunken mt-1 rounded-lg px-3 py-2 text-sm whitespace-pre-wrap">
                        {r.details}
                      </p>
                    ) : null}
                    <CloseRequestForm action={closeRequestAction.bind(null, r.id)} id={r.id} />
                  </li>
                );
              })}
            </ul>
          )}
          {closed.length ? (
            <details className="border-border group border-t">
              <summary className="text-muted hover:text-text flex h-11 cursor-pointer list-none items-center gap-1.5 px-5 text-[13px] font-medium sm:px-6 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
                {t("closedRequests", { count: closed.length })}
              </summary>
              <ul className="divide-border divide-y px-5 pb-3 text-[13px] sm:px-6">
                {closed.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
                    <span className="font-medium">{ta(`privacyKinds.${r.kind}`)}</span>
                    <span className="text-muted">{r.email}</span>
                    <Badge>{ta(`privacyStatuses.${r.status}`)}</Badge>
                    <span className="text-faint tabular ml-auto">
                      {format.dateTime(r.closedAt!, { dateStyle: "medium" })}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>

        <section
          aria-labelledby="register-title"
          className="bg-surface border-border shadow-card overflow-hidden rounded-xl border"
        >
          <div className="flex items-center gap-3 px-5 py-4 sm:px-6">
            <span className="bg-surface-muted text-muted flex size-8 shrink-0 items-center justify-center rounded-full">
              <ShieldAlert className="size-4" strokeWidth={1.75} aria-hidden />
            </span>
            <h2 id="register-title" className="text-[15px] font-medium">
              {t("registerTitle")}
            </h2>
            <span className="text-faint tabular text-[13px]">{incidents.length}</span>
          </div>
          {incidents.length === 0 ? (
            <p className="text-muted border-border border-t px-5 py-4 text-sm sm:px-6">{t("noIncidents")}</p>
          ) : (
            <ul className="border-border divide-border divide-y border-t">
              {incidents.map((i) => (
                <li key={i.id} className="flex flex-col gap-1 px-5 py-4 sm:px-6">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="tabular font-medium">{day(i.occurredOn)}</span>
                    <Badge tone={i.severity === "serious" ? "danger" : "neutral"}>
                      {t(`severities.${i.severity}`)}
                    </Badge>
                    {i.severity === "serious" && !i.reportedToCaiOn ? (
                      <Badge tone="warning">{t("mustReport")}</Badge>
                    ) : null}
                  </p>
                  <p className="text-sm whitespace-pre-wrap">{i.description}</p>
                  <dl className="text-muted mt-1 grid grid-cols-1 gap-x-6 gap-y-0.5 text-[13px] sm:grid-cols-[auto_1fr]">
                    <dt className="text-faint">{t("dataConcerned")}</dt>
                    <dd>{i.dataConcerned}</dd>
                    <dt className="text-faint">{t("peopleConcerned")}</dt>
                    <dd>{i.peopleConcerned}</dd>
                    <dt className="text-faint">{t("measures")}</dt>
                    <dd>{i.measures}</dd>
                  </dl>
                  <IncidentReportingForm
                    action={incidentReportingAction.bind(null, i.id)}
                    id={i.id}
                    reportedToCaiOn={i.reportedToCaiOn}
                    peopleNotifiedOn={i.peopleNotifiedOn}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <Card>
          <CardHeader title={t("newIncident")} description={t("newIncidentBody")} />
          <div className="max-w-2xl">
            <IncidentForm action={recordIncidentAction} />
          </div>
        </Card>
      </div>
    </>
  );
}
