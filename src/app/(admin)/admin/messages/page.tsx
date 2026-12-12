import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AutoRefresh } from "@/components/messages/auto-refresh";
import { InboxList, inboxFilter } from "@/components/messages/inbox-list";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listInbox } from "@/lib/services/messages";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("messages") };
}

export default async function AdminMessagesPage({ searchParams }: PageProps<"/admin/messages">) {
  const viewer = await requireStaff();
  const t = await getTranslations("messages");
  if (!can(viewer, "messages:reply"))
    return (
      <>
        <PageHeader title={t("inboxTitle")} />
        <EmptyState icon={Inbox} title={t("noAccessTitle")} body={t("noAccessBody")} />
      </>
    );
  const filter = inboxFilter((await searchParams).filter);
  const rows = await listInbox(db, viewer, filter);
  return (
    <>
      <PageHeader title={t("inboxTitle")} description={t("inboxSubtitle")} />
      <AutoRefresh />
      <div className="bg-surface border-border shadow-card grid grid-cols-1 overflow-hidden rounded-xl border lg:h-[calc(100dvh-17rem)] lg:min-h-[30rem] lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="lg:border-border flex min-h-0 flex-col lg:border-r">
          <InboxList rows={rows} filter={filter} viewerId={viewer.id} />
        </div>
        <div className="hidden flex-col items-center justify-center px-10 text-center lg:flex">
          <span className="bg-surface-muted text-muted mb-4 flex size-11 items-center justify-center rounded-full">
            <Inbox className="size-5" strokeWidth={1.75} aria-hidden />
          </span>
          <p className="text-[15px] font-medium">{t("pickTitle")}</p>
          <p className="text-muted mt-1 max-w-xs text-sm leading-relaxed">{t("pickBody")}</p>
        </div>
      </div>
    </>
  );
}
