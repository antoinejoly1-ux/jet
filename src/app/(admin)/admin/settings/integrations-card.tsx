import { CalendarSync } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { SyncNowButton } from "@/components/admin/sync-now-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import type { Actor } from "@/lib/auth/policy";
import { db } from "@/lib/db";
import { getSchedulingAdapter } from "@/lib/integrations/scheduling";
import { getIntegrationStatus, type SyncCounts } from "@/lib/services/scheduling-sync";
import { syncNowAction } from "./actions";

const TONE = { connected: "success", error: "danger", disconnected: "neutral" } as const;

/** Scheduling software: whether it's connected, and how the latest pulls went. */
export async function IntegrationsCard({ viewer }: { viewer: Actor }) {
  const t = await getTranslations("integrations");
  const format = await getFormatter();
  const adapter = getSchedulingAdapter();
  const { integrations, recentRuns } = await getIntegrationStatus(db, viewer);
  const current = adapter ? integrations.find((i) => i.provider === adapter.provider) : undefined;
  const status = adapter ? (current?.status ?? "connected") : "disconnected";
  const runs = adapter ? recentRuns.filter((r) => r.provider === adapter.provider).slice(0, 3) : [];

  return (
    <Card className="p-0 sm:p-0">
      <CardHeader title={t("title")} className="mb-0 px-5 pt-5 pb-4 sm:px-6 sm:pt-6" />
      <div className="border-border flex flex-col gap-4 border-t px-5 py-4 sm:flex-row sm:items-start sm:px-6">
        <span className="bg-surface-muted text-muted flex size-10 shrink-0 items-center justify-center rounded-full">
          <CalendarSync className="size-[18px]" strokeWidth={1.75} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {t("scheduling")}
            <Badge tone={TONE[status]}>{t(`statuses.${status}`)}</Badge>
          </p>
          {!adapter ? (
            <p className="text-muted mt-1 max-w-xl text-[13px] leading-relaxed">{t("notConnectedBody")}</p>
          ) : (
            <>
              <p className="text-muted mt-1 text-[13px]">
                {current?.lastSyncedAt
                  ? t("lastSync", { when: format.relativeTime(current.lastSyncedAt) })
                  : t("neverSynced")}
              </p>
              {runs.length > 0 ? (
                <ul className="text-muted mt-2 flex flex-col gap-1 text-xs">
                  {runs.map((r) => {
                    const c = r.counts as Partial<SyncCounts>;
                    return (
                      <li key={r.id} className="tabular">
                        {format.dateTime(r.startedAt, { dateStyle: "short", timeStyle: "short" })} ·{" "}
                        {t("runSummary", {
                          created: c.created ?? 0,
                          updated: c.updated ?? 0,
                          failed: c.failed ?? 0,
                        })}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </>
          )}
        </div>
        {adapter ? (
          <div className="shrink-0">
            <SyncNowButton action={syncNowAction} />
          </div>
        ) : null}
      </div>
    </Card>
  );
}
