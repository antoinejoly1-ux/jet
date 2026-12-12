import { ArrowLeft, CheckCheck, RotateCcw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AssignForm } from "@/components/messages/assign-form";
import { AutoRefresh } from "@/components/messages/auto-refresh";
import { Composer } from "@/components/messages/composer";
import { InboxList, inboxFilter } from "@/components/messages/inbox-list";
import { Thread } from "@/components/messages/thread";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/services/errors";
import { getStaffThread, listInbox, listResponders } from "@/lib/services/messages";
import { assignAction, replyAction, resolveAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("messages") };
}

export default async function ConversationPage({ params, searchParams }: PageProps<"/admin/messages/[id]">) {
  const viewer = await requireStaff();
  if (!can(viewer, "messages:reply")) redirect("/admin/messages");
  const { id } = await params;
  const filter = inboxFilter((await searchParams).filter);
  const t = await getTranslations("messages");
  const [{ conversation, messages }, rows, responders] = await Promise.all([
    getStaffThread(db, viewer, id).catch((e) => (e instanceof NotFoundError ? notFound() : Promise.reject(e))),
    listInbox(db, viewer, filter),
    listResponders(db, viewer),
  ]);
  const resolved = !!conversation.resolvedAt;

  return (
    <>
      <h1 className="sr-only">{t("conversationWith", { name: conversation.ownerName })}</h1>
      <AutoRefresh />
      <div className="bg-surface border-border shadow-card grid overflow-hidden rounded-xl border lg:h-[calc(100dvh-8rem)] lg:min-h-[32rem] lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="lg:border-border hidden min-h-0 lg:flex lg:flex-col lg:border-r">
          <InboxList rows={rows} filter={filter} activeId={id} viewerId={viewer.id} />
        </div>
        <section aria-label={t("conversationLabel")} className="flex min-h-[70dvh] min-w-0 flex-col lg:min-h-0">
          <header className="border-border flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5 sm:px-5">
            <Link
              href="/admin/messages"
              className="hover:bg-surface-muted -ml-2 inline-flex size-9 items-center justify-center rounded-full lg:hidden"
              aria-label={t("backToInbox")}
            >
              <ArrowLeft className="size-4" aria-hidden />
            </Link>
            <Avatar name={conversation.ownerName} image={conversation.ownerImage} className="hidden size-9 sm:flex" />
            <div className="min-w-0 flex-1">
              <Link
                href={`/admin/owners/${conversation.ownerId}`}
                className="block truncate text-sm font-medium hover:underline"
              >
                {conversation.ownerName}
              </Link>
              <p className="text-muted truncate text-xs">
                {[conversation.ownerEmail, conversation.ownerPhone].filter(Boolean).join(" · ")}
              </p>
            </div>
            <AssignForm
              action={assignAction.bind(null, id)}
              current={conversation.assignedToUserId ?? ""}
              people={responders.map((r) => ({
                id: r.id,
                name: r.id === viewer.id ? t("me", { name: r.name }) : r.name,
              }))}
            />
            <form action={resolveAction.bind(null, id, !resolved)}>
              <Button type="submit" size="sm" variant="secondary" className="max-md:w-8 max-md:px-0">
                {resolved ? <RotateCcw aria-hidden /> : <CheckCheck aria-hidden />}
                <span className="max-md:sr-only">{resolved ? t("reopen") : t("resolve")}</span>
              </Button>
            </form>
          </header>
          <div
            tabIndex={0}
            className="focus-visible:ring-ring min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-inset"
          >
            <Thread messages={messages} perspective="staff" viewerId={viewer.id} empty={t("staffEmpty")} />
          </div>
          <div className="border-border bg-surface border-t p-3 sm:px-5 sm:py-4">
            <Composer
              action={replyAction.bind(null, id)}
              placeholder={t("staffPlaceholder")}
              resolveLabel={t("replyAndResolve")}
            />
          </div>
        </section>
      </div>
    </>
  );
}
