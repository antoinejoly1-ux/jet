import { FileJson, KeyRound, Webhook, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ApiKeyForm, RevokeKeyButton, TestHookButton, WebhookForm } from "@/components/admin/developer-forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { API_SCOPES, can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listApiKeys } from "@/lib/services/api-keys";
import { listWebhooks } from "@/lib/services/webhooks";
import { WEBHOOK_EVENTS } from "@/lib/webhook-events";
import {
  createApiKeyAction,
  createWebhookAction,
  revokeApiKeyAction,
  setWebhookEnabledAction,
  testWebhookAction,
} from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("developers"))("title") };
}

export default async function DevelopersPage() {
  const viewer = await requireStaff();
  if (!can(viewer, "integrations:manage")) redirect("/admin/settings");
  const t = await getTranslations("developers");
  const format = await getFormatter();
  const [keys, hooks] = await Promise.all([listApiKeys(db, viewer), listWebhooks(db, viewer)]);
  const when = (d: Date | null) => (d ? format.relativeTime(d) : t("never"));

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Button asChild size="sm" variant="outline">
            <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
              <FileJson aria-hidden />
              {t("openapi")}
            </a>
          </Button>
        }
      />
      <div className="flex flex-col gap-6">
        <section
          aria-labelledby="keys-title"
          className="bg-surface border-border shadow-card overflow-hidden rounded-xl border"
        >
          <SectionHead id="keys-title" icon={KeyRound} title={t("keysTitle")} count={keys.length} />
          {keys.length === 0 ? (
            <p className="text-muted border-border border-t px-5 py-4 text-sm sm:px-6">{t("noKeys")}</p>
          ) : (
            <ul className="border-border divide-border divide-y border-t">
              {keys.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:px-6">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {k.name}
                      <code className="bg-surface-muted text-muted rounded-md px-1.5 py-0.5 font-mono text-xs font-normal">
                        {k.prefix}_…
                      </code>
                      {k.revokedAt ? <Badge>{t("revoked")}</Badge> : null}
                    </p>
                    <p className="text-muted mt-0.5 text-[13px]">
                      {k.scopes.join(", ")} · {t("lastUsed", { when: when(k.lastUsedAt) })}
                    </p>
                  </div>
                  {!k.revokedAt ? <RevokeKeyButton action={revokeApiKeyAction.bind(null, k.id)} /> : null}
                </li>
              ))}
            </ul>
          )}
          <div className="bg-sidebar border-border border-t px-5 py-5 sm:px-6">
            <div className="max-w-xl">
              <ApiKeyForm
                action={createApiKeyAction}
                scopes={API_SCOPES.map((s) => ({ value: s, label: t(`scopeNames.${s.replace(":", "_")}`) }))}
              />
            </div>
          </div>
        </section>

        <section
          aria-labelledby="hooks-title"
          className="bg-surface border-border shadow-card overflow-hidden rounded-xl border"
        >
          <SectionHead id="hooks-title" icon={Webhook} title={t("hooksTitle")} count={hooks.length} />
          {hooks.length === 0 ? (
            <p className="text-muted border-border border-t px-5 py-4 text-sm sm:px-6">{t("noHooks")}</p>
          ) : (
            <ul className="border-border divide-border divide-y border-t">
              {hooks.map((h) => (
                <li key={h.id} className="flex flex-col gap-2 px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {h.name || h.url}
                        <Badge tone={h.disabledAt ? "neutral" : "success"}>
                          {h.disabledAt ? t("disabled") : t("active")}
                        </Badge>
                      </p>
                      <p className="text-muted mt-0.5 font-mono text-xs break-all">{h.url}</p>
                      <p className="text-faint mt-0.5 text-xs">{h.events.join(", ")}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!h.disabledAt ? <TestHookButton action={testWebhookAction.bind(null, h.id)} /> : null}
                      <form action={setWebhookEnabledAction.bind(null, h.id, !!h.disabledAt)}>
                        <Button type="submit" size="sm" variant="ghost">
                          {h.disabledAt ? t("enable") : t("disable")}
                        </Button>
                      </form>
                    </div>
                  </div>
                  {h.deliveries.length ? (
                    <ul className="bg-surface-sunken flex flex-col gap-1 rounded-lg px-3 py-2.5 text-xs">
                      {h.deliveries.slice(0, 5).map((d) => (
                        <li key={d.id} className="tabular flex flex-wrap gap-x-2">
                          <span
                            className={
                              d.deliveredAt ? "text-success" : d.nextAttemptAt ? "text-warning" : "text-danger"
                            }
                          >
                            {d.deliveredAt
                              ? t("delivered")
                              : d.nextAttemptAt
                                ? t("retrying", { attempts: d.attempts })
                                : t("gaveUp")}
                          </span>
                          <span className="font-mono">{d.type}</span>
                          <span className="text-muted">
                            {d.responseStatus ? `HTTP ${d.responseStatus} · ` : d.lastError ? `${d.lastError} · ` : ""}
                            {format.relativeTime(d.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <div className="bg-sidebar border-border border-t px-5 py-5 sm:px-6">
            <div className="max-w-xl">
              <WebhookForm action={createWebhookAction} events={WEBHOOK_EVENTS.map((e) => ({ value: e, label: e }))} />
            </div>
          </div>
        </section>
      </div>
      <p className="text-muted mt-5 text-[13px]">{t("docsHint")}</p>
    </>
  );
}

function SectionHead({ id, icon: Icon, title, count }: { id: string; icon: LucideIcon; title: string; count: number }) {
  return (
    <div className="flex items-center gap-3 px-5 py-4 sm:px-6">
      <span className="bg-surface-muted text-muted flex size-8 shrink-0 items-center justify-center rounded-full">
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </span>
      <h2 id={id} className="text-[15px] font-medium">
        {title}
      </h2>
      <span className="text-faint tabular text-[13px]">{count}</span>
    </div>
  );
}
