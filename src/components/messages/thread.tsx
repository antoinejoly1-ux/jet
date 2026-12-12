import { CalendarClock, PlaneTakeoff, Users } from "lucide-react";
import { Paperclip } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import type { MessageMeta } from "@/lib/services/flight-requests";
import { getFormatter, getTranslations } from "next-intl/server";
import { zonedDay, zonedLocalToUtc } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ScrollToEnd } from "./scroll-to-end";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";

export type ThreadMessage = {
  id: string;
  body: string;
  createdAt: Date;
  readAt: Date | null;
  senderUserId: string | null;
  senderName: string | null;
  senderImage?: string | null;
  fromStaff: boolean;
  attachmentFileId: string | null;
  attachmentName: string | null;
  meta?: MessageMeta | null;
};

/** A flight request as a card: the route large, the when and who below, and its state. */
async function FlightRequestCard({
  meta,
  messageId,
  perspective,
}: {
  meta: NonNullable<MessageMeta>;
  messageId: string;
  perspective: "owner" | "staff";
}) {
  const t = await getTranslations("requestFlight.card");
  const format = await getFormatter();
  const date = (d: string) =>
    format.dateTime(new Date(`${d}T12:00:00`), { weekday: "short", day: "numeric", month: "long" });
  const at = (d: string, time: string | null | undefined) =>
    time ? format.dateTime(zonedLocalToUtc(`${d}T${time}`)!, { hour: "numeric", minute: "2-digit" }) : null;
  const stage =
    meta.status === "requested" && meta.flightId
      ? "outboundPlanned"
      : meta.status === "requested"
        ? "requested"
        : meta.status;
  const open = meta.status === "requested";
  return (
    <div className="border-border bg-surface shadow-card w-72 max-w-full rounded-xl border p-4 text-left sm:w-80">
      <p className="text-muted flex items-center gap-2 text-[13px]">
        <PlaneTakeoff className="size-3.5" strokeWidth={1.75} aria-hidden />
        {t("title")} · {meta.registration}
      </p>
      <p
        className={cn(
          "mt-2.5 text-xl leading-7 tracking-[-0.01em]",
          (meta.status === "withdrawn" || meta.status === "declined") && "text-muted line-through",
        )}
      >
        {meta.from} <span className="text-muted">→</span> {meta.to}
      </p>
      <p className="text-muted mt-2 flex items-center gap-2 text-sm">
        <CalendarClock className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
        <span className="first-letter:uppercase">
          {date(meta.date)} · {at(meta.date, meta.time) ?? t("flexible")}
        </span>
      </p>
      {meta.returnDate ? (
        <p className="text-muted mt-1 pl-5.5 text-sm">
          {t("return", {
            date: [date(meta.returnDate), at(meta.returnDate, meta.returnTime)].filter(Boolean).join(" · "),
          })}
        </p>
      ) : null}
      <p className="text-muted mt-1 flex items-center gap-2 text-sm">
        <Users className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
        {t("passengers", { count: meta.passengers })}
      </p>
      {meta.notes ? <p className="mt-3 text-sm leading-relaxed whitespace-pre-wrap">{meta.notes}</p> : null}
      {meta.status === "declined" && meta.declineReason ? (
        <p className="bg-danger/8 mt-3 rounded-lg px-3 py-2 text-sm leading-relaxed">
          {t("reason", { reason: meta.declineReason })}
        </p>
      ) : null}
      <div className="border-border mt-4 flex items-center justify-between gap-3 border-t pt-3">
        {stage === "outboundPlanned" ? (
          <Badge tone="info">{t("outboundPlanned")}</Badge>
        ) : (
          <StatusBadge kind="request" status={stage === "requested" ? "pending" : stage} />
        )}
        {perspective === "staff" && open ? (
          <Button asChild size="sm" variant="secondary">
            <Link href={`/admin/flights/new?request=${messageId}`}>{meta.flightId ? t("planReturn") : t("plan")}</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Messages as bubbles: the viewer's side on the right. Owners see "Dispatch"
 * plus the dispatcher's name; staff see who on the team wrote each reply.
 * Consecutive messages from one person read as one run: their face and name
 * once at the top, the time once at the bottom.
 */
export async function Thread({
  messages,
  perspective,
  viewerId,
  empty,
}: {
  messages: ThreadMessage[];
  /** Which side is "mine": the owner's messages, or the team's. */
  perspective: "owner" | "staff";
  /** The person reading: a colleague's (or co-owner's) message on their side shows its author. */
  viewerId?: string;
  empty: string;
}) {
  const t = await getTranslations("messages");
  const format = await getFormatter();
  const today = zonedDay(new Date());
  const lastMine = [...messages].reverse().find((m) => (perspective === "staff") === m.fromStaff);

  if (messages.length === 0)
    return <p className="text-muted flex flex-1 items-center justify-center px-6 py-16 text-center text-sm">{empty}</p>;

  const days = messages.map((m) => zonedDay(m.createdAt));
  // A run ends with a new day, a new author, or a pause of more than ten minutes.
  const sameRun = (a: number, b: number) =>
    days[a] === days[b] &&
    messages[a]!.senderUserId === messages[b]!.senderUserId &&
    Math.abs(messages[b]!.createdAt.getTime() - messages[a]!.createdAt.getTime()) <= 10 * 60_000;
  return (
    <ol className="flex flex-col px-4 py-5 sm:px-6" aria-label={t("threadLabel")}>
      {messages.map((m, i) => {
        const mine = (perspective === "staff") === m.fromStaff;
        const day = days[i]!;
        const separator = i === 0 || day !== days[i - 1];
        const first = i === 0 || !sameRun(i - 1, i);
        const last = i === messages.length - 1 || !sameRun(i, i + 1);
        const author = mine
          ? viewerId && m.senderUserId && m.senderUserId !== viewerId
            ? m.senderName
            : null
          : m.fromStaff
            ? perspective === "owner"
              ? t("dispatchName", { name: m.senderName ?? "" })
              : (m.senderName ?? t("team"))
            : (m.senderName ?? "");
        return (
          <li key={m.id} className={cn("flex flex-col", first ? (i === 0 ? "" : "mt-4") : "mt-1")}>
            {separator ? (
              <p className={cn("text-muted mb-4 text-center text-xs first-letter:uppercase", i > 0 && "mt-2")}>
                {day === today
                  ? t("today")
                  : format.dateTime(m.createdAt, { weekday: "long", day: "numeric", month: "long" })}
              </p>
            ) : null}
            <div className={cn("flex max-w-[85%] gap-2 sm:max-w-[70%]", mine ? "self-end" : "self-start")}>
              {!mine ? (
                // Their face once per run, level with the first bubble; an empty column keeps the rest aligned.
                <span className="w-7 shrink-0">
                  {first ? (
                    <Avatar
                      name={m.senderName ?? "?"}
                      image={m.senderImage}
                      className="mt-5 size-7 text-[10px] tracking-normal"
                    />
                  ) : null}
                </span>
              ) : null}
              <div className={cn("flex min-w-0 flex-col gap-1", mine ? "items-end" : "items-start")}>
                {first && author ? <span className="text-muted px-1 text-xs font-medium">{author}</span> : null}
                {m.meta?.kind === "flight_request" ? (
                  <FlightRequestCard meta={m.meta} messageId={m.id} perspective={perspective} />
                ) : (
                  <div
                    className={cn(
                      "rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap",
                      // A flat accent tint, not the accent fill: that stays for the composer's Send (UI-05).
                      mine ? "bg-accent-soft text-text" : "bg-surface-muted text-text",
                      // The tail sits on the run's last bubble only.
                      last && (mine ? "rounded-br-md" : "rounded-bl-md"),
                    )}
                  >
                    {m.body}
                    {m.attachmentFileId ? (
                      <a
                        href={`/files/${m.attachmentFileId}?inline=1`}
                        target="_blank"
                        rel="noreferrer"
                        className={cn(
                          "mt-1 flex items-center gap-1.5 font-medium underline underline-offset-2",
                          !m.body && "mt-0",
                        )}
                      >
                        <Paperclip className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">{m.attachmentName ?? t("attachment")}</span>
                      </a>
                    ) : null}
                  </div>
                )}
                {last ? (
                  <span className="text-muted tabular px-1 text-[11px]">
                    {format.dateTime(m.createdAt, { hour: "numeric", minute: "2-digit" })}
                    {mine && m.id === lastMine?.id && m.readAt ? ` · ${t("read")}` : ""}
                  </span>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
      <ScrollToEnd marker={messages.at(-1)?.id ?? ""} />
    </ol>
  );
}
