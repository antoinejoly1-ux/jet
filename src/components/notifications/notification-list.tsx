import {
  Bell,
  CalendarCheck,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileText,
  MessageSquare,
  PiggyBank,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import type { listNotifications } from "@/lib/services/notification-center";
import { notificationValues } from "@/lib/notification-types";
import { zonedDay } from "@/lib/time";
import { cn } from "@/lib/utils";

type Item = Awaited<ReturnType<typeof listNotifications>>[number];

const KINDS = [
  "invoice",
  "budget",
  "hours",
  "maintenance",
  "message",
  "access",
  "sync",
  "privacy",
  "flight",
  "report",
] as const;
type Kind = (typeof KINDS)[number];

const ICONS: Record<Kind, LucideIcon> = {
  invoice: FileText,
  budget: PiggyBank,
  hours: Clock,
  maintenance: Wrench,
  message: MessageSquare,
  access: UserPlus,
  sync: RefreshCw,
  privacy: ShieldCheck,
  flight: CalendarCheck,
  report: ClipboardCheck,
};

const kindOf = (type: string): Kind | null => {
  const k = type.split(".")[0];
  return (KINDS as readonly string[]).includes(k) ? (k as Kind) : null;
};

/** The bell's page: newest first, grouped by day, unread ones marked, each a link to what it's about. */
export async function NotificationList({ items, staff = false }: { items: Item[]; staff?: boolean }) {
  const t = await getTranslations("notifications");
  const format = await getFormatter();
  const locale = await getLocale();
  // The team's bell isn't about invoices and budgets: it says what it does carry.
  if (items.length === 0)
    return <EmptyState icon={Bell} title={t("emptyTitle")} body={t(staff ? "emptyBodyStaff" : "emptyBody")} />;

  const today = zonedDay(new Date());
  const groups = [
    { id: "today", label: t("today"), items: items.filter((n) => zonedDay(n.createdAt) === today) },
    { id: "earlier", label: t("earlier"), items: items.filter((n) => zonedDay(n.createdAt) !== today) },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-8">
      {groups.map((g) => (
        <section key={g.id} aria-labelledby={`notifications-${g.id}`} className="flex flex-col gap-3">
          <h2 id={`notifications-${g.id}`} className="text-muted px-1 text-[13px] font-medium">
            {g.label}
          </h2>
          <ul className="bg-surface border-border shadow-card divide-border divide-y overflow-hidden rounded-xl border">
            {g.items.map((n) => {
              const kind = kindOf(n.type);
              const Icon = kind ? ICONS[kind] : Bell;
              const unread = !n.readAt;
              return (
                <li key={n.id}>
                  <Link
                    href={n.href as Route}
                    className="group hover:bg-surface-sunken focus-visible:bg-surface-sunken flex items-start gap-3.5 px-4 py-4 sm:px-5"
                  >
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-full",
                        unread ? "bg-accent-soft text-accent" : "bg-surface-muted text-muted",
                      )}
                      aria-hidden
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className={cn("block text-sm leading-snug", unread ? "font-medium" : "text-muted")}>
                        {t(`types.${n.type}`, notificationValues(n.data, locale))}
                        {unread ? <span className="sr-only"> ({t("unread")})</span> : null}
                      </span>
                      <span className="text-muted text-xs">
                        {kind ? `${t(`kinds.${kind}`)} · ` : null}
                        {format.relativeTime(n.createdAt)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3 self-center">
                      {unread ? <span className="bg-accent size-2 rounded-full" aria-hidden /> : null}
                      <span
                        className="border-border text-muted group-hover:text-text hidden h-8 items-center gap-1 rounded-md border px-3 text-[13px] font-medium sm:inline-flex"
                        aria-hidden
                      >
                        {t("open")}
                      </span>
                      <ChevronRight className="text-muted size-4 sm:hidden" aria-hidden />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
