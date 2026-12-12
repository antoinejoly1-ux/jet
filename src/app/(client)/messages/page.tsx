import { Clock, Headset } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { ContactButtons } from "@/components/common/contact-buttons";
import { AutoRefresh } from "@/components/messages/auto-refresh";
import { Composer } from "@/components/messages/composer";
import { Thread } from "@/components/messages/thread";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { getInvoiceDetail } from "@/lib/services/billing";
import { getOwnerThread } from "@/lib/services/messages";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";
import { sendOwnerMessageAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("messages") };
}

/** The team's mark in the inbox: a headset in a soft accent circle. */
function DispatchMark({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={`bg-accent-soft text-accent flex shrink-0 items-center justify-center rounded-full ${size === "sm" ? "size-9" : "size-10"}`}
    >
      <Headset className="size-[18px]" strokeWidth={1.75} />
    </span>
  );
}

export default async function OwnerMessagesPage({ searchParams }: PageProps<"/messages">) {
  const viewer = await requireAccess();
  const t = await getTranslations("messages");
  const format = await getFormatter();
  const sp = await searchParams;
  const ownerId = viewer.ownerIds.find((id) => id === sp.owner) ?? viewer.ownerIds[0];

  if (!ownerId)
    return (
      <>
        <PageHeader title={t("title")} />
        <Alert>{t("noOwner")}</Alert>
      </>
    );

  // Staff viewing as the owner see the thread but don't mark it read for them.
  // Office hours, operator time: 7 h to 19 h. Outside them, say when to expect an answer and how to reach someone now.
  const hour = Number(
    new Intl.DateTimeFormat("en-CA", { hour: "numeric", hourCycle: "h23", timeZone: OPERATOR_TIME_ZONE }).format(
      new Date(),
    ),
  );
  const open = hour >= 7 && hour < 19;
  const thread = await getOwnerThread(db, viewer, ownerId, { markRead: !viewer.viewingAs });
  // « Question this invoice »: the message starts with the invoice's reference, for the team to find it.
  const invoice =
    typeof sp.invoice === "string" ? await getInvoiceDetail(db, viewer, sp.invoice).catch(() => null) : null;
  const about = invoice
    ? t("aboutInvoice", {
        number: invoice.invoice.number,
        amount: formatMoney(invoice.invoice.totalCents, invoice.invoice.currency, viewer.locale),
      })
    : null;
  const last = thread.messages.at(-1);
  const lastWhen = last
    ? zonedDay(last.createdAt) === zonedDay(new Date())
      ? format.dateTime(last.createdAt, { hour: "numeric", minute: "2-digit" })
      : format.dateTime(last.createdAt, { day: "numeric", month: "short" })
    : null;
  const hint = open ? t("responseHint") : t("responseHintClosed");

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} actions={<ContactButtons />} />
      <AutoRefresh />
      <div
        // On a phone the conversation fills the screen above the tab bar, composer at the bottom.
        className="bg-surface border-border shadow-card grid h-[calc(100dvh-20rem-env(safe-area-inset-bottom))] min-h-[22rem] overflow-hidden rounded-xl border sm:h-[calc(100dvh-17rem)] sm:min-h-[30rem] lg:grid-cols-[288px_minmax(0,1fr)]"
      >
        {/* The inbox side: the conversation with the team, and when they answer. */}
        <aside
          aria-label={t("conversations")}
          className="border-border bg-sidebar hidden min-h-0 flex-col border-r lg:flex"
        >
          <p className="border-border flex h-14 shrink-0 items-center border-b px-4 text-[15px] font-medium">
            {t("conversations")}
          </p>
          <div className="p-2">
            <div className="bg-surface-muted flex items-start gap-3 rounded-lg px-3 py-3">
              <DispatchMark size="sm" />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">{t("dispatchTeam")}</span>
                  {lastWhen ? <span className="text-muted tabular shrink-0 text-xs">{lastWhen}</span> : null}
                </p>
                {/* Not the last message itself: the thread shows it, and it should appear once on the page. */}
                <p className="text-muted mt-0.5 text-[13px] leading-snug">{hint}</p>
              </div>
            </div>
          </div>
          <div className="text-muted border-border mt-auto flex flex-col gap-1.5 border-t px-4 py-4 text-[13px] leading-relaxed">
            <p className="flex items-start gap-2">
              <Clock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {t("officeHours")}
            </p>
          </div>
        </aside>

        <section aria-label={t("conversationLabel")} className="flex min-h-0 min-w-0 flex-col">
          <header className="border-border flex h-14 shrink-0 items-center gap-3 border-b px-4 sm:px-5">
            <DispatchMark size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{t("dispatchTeam")}</p>
              <p className="text-muted truncate text-xs lg:hidden">{hint}</p>
            </div>
          </header>
          {/* Focusable so keyboard users can scroll the thread. */}
          <div
            tabIndex={0}
            className="focus-visible:ring-ring flex min-h-0 flex-1 flex-col overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-inset"
          >
            <Thread
              messages={thread.messages}
              perspective="owner"
              viewerId={viewer.viewingAs ? undefined : viewer.id}
              empty={t("ownerEmpty")}
            />
          </div>
          <div className="border-border bg-surface border-t p-3 sm:px-5 sm:py-4">
            {viewer.viewingAs ? (
              <p className="text-muted text-sm">{t("viewAsReadOnly")}</p>
            ) : !can(viewer, "messages:send", { ownerIds: [ownerId] }) ? (
              <p className="text-muted text-sm">{t("readOnlyMember")}</p>
            ) : (
              <Composer
                action={sendOwnerMessageAction.bind(null, ownerId)}
                placeholder={t("ownerPlaceholder")}
                initialBody={about ?? undefined}
              />
            )}
          </div>
        </section>
      </div>
    </>
  );
}
