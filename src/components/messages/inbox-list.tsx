import type { Route } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Avatar } from "@/components/ui/avatar";
import { PersonAvatar } from "@/components/ui/person";
import type { InboxFilter } from "@/lib/services/messages";
import { zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";

type Row = {
  id: string;
  ownerName: string;
  ownerImage?: string | null;
  assignedToName: string | null;
  assignedToImage?: string | null;
  lastMessageAt: Date | string | null;
  lastBody: string | null;
  lastSender?: { id: string; name: string; staff: boolean } | null;
  unread: number;
};

/** The conversation list: filter tabs, then one row per owner with the latest line. */
export async function InboxList({
  rows,
  filter,
  activeId,
  viewerId,
}: {
  rows: Row[];
  filter: InboxFilter;
  activeId?: string;
  /** The signed-in team member: their own last reply reads « You: … ». */
  viewerId?: string;
}) {
  const t = await getTranslations("messages");
  const format = await getFormatter();
  const now = new Date();
  const today = zonedDay(now);
  const yesterday = zonedDay(new Date(now.getTime() - 86_400_000));
  // Like a phone's inbox: the time today, then « Yesterday », the weekday this week, the date before.
  const when = (value: Date | string) => {
    const d = new Date(value);
    const day = zonedDay(d);
    if (day === today) return format.dateTime(d, { hour: "numeric", minute: "2-digit" });
    if (day === yesterday) return t("yesterday");
    if (now.getTime() - d.getTime() < 6 * 86_400_000) return format.dateTime(d, { weekday: "short" });
    return format.dateTime(d, { day: "numeric", month: "short" });
  };
  const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
  const href = (f: InboxFilter, id?: string) =>
    `/admin/messages${id ? `/${id}` : ""}${f === "waiting" ? "" : `?filter=${f}`}` as Route;

  return (
    <div className="flex min-h-0 flex-col">
      <nav
        aria-label={t("filters")}
        className="border-border flex h-14 shrink-0 items-center gap-0.5 overflow-x-auto border-b px-2"
      >
        {(["waiting", "open", "mine", "resolved"] as const).map((f) => (
          <Link
            key={f}
            href={href(f)}
            aria-current={f === filter ? "page" : undefined}
            className="text-muted hover:text-text aria-[current=page]:bg-surface-muted aria-[current=page]:text-text flex h-8 shrink-0 items-center rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors"
          >
            {t(`filterNames.${f}`)}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="text-muted px-6 py-12 text-center text-sm">{t(`emptyFilter.${filter}`)}</p>
      ) : (
        <ul className="divide-border min-h-0 flex-1 divide-y overflow-y-auto">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={href(filter, r.id)}
                aria-current={r.id === activeId ? "true" : undefined}
                className="hover:bg-surface-sunken aria-[current=true]:bg-surface-muted flex items-start gap-3 px-4 py-3.5 transition-colors"
              >
                <Avatar name={r.ownerName} image={r.ownerImage} className="mt-0.5 size-9" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-sm", r.unread ? "font-semibold" : "font-medium")}>
                      {r.ownerName}
                    </span>
                    {r.lastMessageAt ? (
                      <span
                        className={cn(
                          "tabular shrink-0 text-xs",
                          filter === "waiting" ? "text-warning font-medium" : "text-muted",
                        )}
                      >
                        {filter === "waiting" ? format.relativeTime(new Date(r.lastMessageAt)) : when(r.lastMessageAt)}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-[13px]", r.unread ? "text-text" : "text-muted")}>
                      {r.lastSender?.staff ? (
                        <span className="text-faint">
                          {t("previewBy", {
                            name: r.lastSender.id === viewerId ? t("you") : firstName(r.lastSender.name),
                          })}{" "}
                        </span>
                      ) : null}
                      {r.lastBody || t("attachment")}
                    </span>
                    {r.unread ? (
                      <span className="bg-accent text-accent-foreground tabular min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-medium">
                        {r.unread}
                        <span className="sr-only"> {t("unreadSuffix")}</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="text-muted mt-0.5 flex items-center gap-1.5 text-xs">
                    {r.assignedToName ? (
                      <>
                        <PersonAvatar name={r.assignedToName} image={r.assignedToImage} />
                        <span className="truncate">{r.assignedToName}</span>
                      </>
                    ) : (
                      t("unassigned")
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const inboxFilter = (value: unknown): InboxFilter =>
  value === "open" || value === "mine" || value === "resolved" ? value : "waiting";
