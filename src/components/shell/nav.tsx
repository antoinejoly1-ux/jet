"use client";

import { ChevronDown, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Fragment, useEffect, useRef, useState } from "react";
import type { Route } from "next";
import { useRequestFlight } from "@/components/flights/request-flight";
import { AnimatedIcon, type AnimatedIconName } from "@/components/animated-icons/AnimatedIcon";
import { cn } from "@/lib/utils";

export type Side = "client" | "admin";
/** Unread counts shown next to destinations, by item key. */
export type Badges = Partial<Record<string, number>>;

/**
 * A count beside a destination, like a chat app's: messages are unread, invoices past due are a
 * warning in red, anything else counted (reports, requests) is to handle. On the lime pill of the
 * page you are on, it turns to a quiet dark tint.
 */
function Count({
  n,
  className,
  item,
  onAccent = false,
  urgent = item === "invoices",
}: {
  n: number | undefined;
  className?: string;
  item?: string;
  onAccent?: boolean;
  /** Red rather than the accent: something is late. */
  urgent?: boolean;
}) {
  const t = useTranslations("nav");
  if (!n) return null;
  const label = item === "messages" || !item ? "unread" : item === "invoices" ? "overdue" : "pending";
  return (
    <span
      className={cn(
        "tabular inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold",
        urgent
          ? "bg-danger text-background"
          : onAccent
            ? "bg-on-accent/12 text-on-accent"
            : "bg-accent text-accent-foreground",
        className,
      )}
    >
      <span aria-hidden>{n > 99 ? "99+" : n}</span>
      <span className="sr-only">{t(label, { count: n })}</span>
    </span>
  );
}

type Item = { href: Route; key: string; icon: AnimatedIconName; mobile?: boolean };
type Group = { key: string | null; items: Item[] };

const CLIENT: Group[] = [
  {
    key: null,
    items: [
      { href: "/", key: "home", icon: "home", mobile: true },
      { href: "/availability", key: "availability", icon: "calendar", mobile: true },
      { href: "/flights", key: "flights", icon: "list" },
      { href: "/messages", key: "messages", icon: "chat", mobile: true },
      { href: "/finances", key: "finances", icon: "wallet" },
      { href: "/invoices", key: "invoices", icon: "invoice" },
      { href: "/aircraft", key: "aircraft", icon: "plane" },
      { href: "/billing", key: "billing", icon: "receipt" },
    ],
  },
  { key: "settings", items: [{ href: "/account", key: "settings", icon: "settings" }] },
];

const ADMIN: Group[] = [
  {
    key: "operations",
    items: [
      { href: "/admin", key: "dashboard", icon: "home", mobile: true },
      { href: "/admin/aircraft", key: "aircraft", icon: "plane" },
      { href: "/admin/flights", key: "flights", icon: "planeTakeoff", mobile: true },
      { href: "/admin/maintenance", key: "maintenance", icon: "wrench" },
      { href: "/admin/messages", key: "messages", icon: "inbox", mobile: true },
    ],
  },
  {
    key: "clients",
    items: [{ href: "/admin/owners", key: "owners", icon: "people", mobile: true }],
  },
  {
    key: "finance",
    items: [
      { href: "/admin/flight-reports", key: "flightReports", icon: "clipboard" },
      { href: "/admin/transactions", key: "transactions", icon: "ledger" },
      { href: "/admin/invoices", key: "invoices", icon: "invoice" },
      { href: "/admin/imports", key: "imports", icon: "upload" },
    ],
  },
  { key: "settings", items: [{ href: "/admin/settings", key: "settings", icon: "settings" }] },
];

/** The side's destinations, minus any the viewer has no access to (by item key). */
const groupsFor = (side: Side, hidden: readonly string[] = []) =>
  (side === "admin" ? ADMIN : CLIENT)
    .map((g) => ({ ...g, items: g.items.filter((i) => !hidden.includes(i.key)) }))
    .filter((g) => g.items.length > 0);

function useIsActive() {
  const pathname = usePathname();
  return (href: string) => (href === "/" || href === "/admin" ? pathname === href : pathname.startsWith(href));
}

/** Cookie once used to remember a collapsed rail; the sidebar now always shows its labels. */
export const RAIL_COOKIE = "rail";

/**
 * The desktop sidebar, after Mercury: the workspace row at the top, the
 * Client | Admin switch for staff, quiet 36 px rows with the current page on a
 * grey pill, small section labels, and the way to reach the team at the foot.
 */
export function Sidebar({
  side,
  badges = {},
  hidden,
  brand,
  switcher,
  footer,
}: {
  side: Side;
  badges?: Badges;
  hidden?: readonly string[];
  /** The workspace row: the Univair mark and name. */
  brand: React.ReactNode;
  /** Staff only: the Client | Admin segmented switch. */
  switcher?: React.ReactNode;
  /** At the foot: help and the team. */
  footer?: React.ReactNode;
}) {
  const t = useTranslations("nav");
  const isActive = useIsActive();
  return (
    <aside className="border-border bg-sidebar sticky top-0 z-40 hidden h-dvh w-[248px] flex-col border-r lg:flex">
      <div className="border-border flex h-16 shrink-0 items-center border-b px-4">{brand}</div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-4">
        {switcher ? <div className="mb-4 px-1">{switcher}</div> : null}
        <nav aria-label={t("label")} className="flex flex-col gap-5">
          {groupsFor(side, hidden).map((group) => (
            <div key={group.key ?? "main"} className="flex flex-col gap-0.5">
              {group.key ? (
                <p className="text-muted mb-1 px-3 text-xs font-medium">{t(`groups.${group.key}`)}</p>
              ) : null}
              {group.items.map(({ href, key, icon }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={cn(
                    "ai-trigger press text-text/80 hover:bg-surface-muted hover:text-text flex h-9 items-center gap-3 rounded-full px-3.5 text-sm",
                    // The page you are on: the lime pill of the reference nav.
                    "aria-[current=page]:accent-fill aria-[current=page]:font-semibold",
                    isActive(href) && "is-active",
                  )}
                >
                  <AnimatedIcon
                    name={icon}
                    size={18}
                    className={cn("shrink-0", isActive(href) ? "text-current" : "text-muted")}
                  />
                  <span className="min-w-0 flex-1 truncate">{t(`items.${key}`)}</span>
                  <Count n={badges[key]} item={key} onAccent={isActive(href)} />
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </div>
      {footer ? <div className="border-border shrink-0 border-t p-3">{footer}</div> : null}
    </aside>
  );
}

/** Every destination with its name, large, for the phone "More" menu. */
function MenuList({
  side,
  badges = {},
  hidden,
}: {
  side: Side;
  badges?: Badges;
  /** Destinations not to list: those without access, and those already in the tab bar. */
  hidden?: readonly string[];
}) {
  const t = useTranslations("nav");
  const isActive = useIsActive();
  return (
    <nav aria-label={t("label")} className="flex flex-col gap-6">
      {groupsFor(side, hidden).map((group) => (
        <div key={group.key ?? "main"}>
          {group.key && group.items.length > 1 ? (
            <p className="text-muted mb-1 text-xs font-medium">{t(`groups.${group.key}`)}</p>
          ) : null}
          <ul className="divide-border divide-y">
            {group.items.map(({ href, key, icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={cn(
                    "ai-trigger text-text aria-[current=page]:text-accent flex h-13 items-center gap-3.5 text-base",
                    isActive(href) && "is-active",
                  )}
                >
                  <AnimatedIcon name={icon} size={20} className="text-muted" />
                  <span className="flex-1">{t(`items.${key}`)}</span>
                  <Count n={badges[key]} item={key} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * The action button at the foot of the sidebar: request a flight (owners who
 * can), call the team (other owner logins), or plan a flight (staff).
 */
export type Fab =
  { kind: "request"; callHref: string | null } | { kind: "call"; href: string } | { kind: "newFlight"; href: Route };

export function FloatingAction({ fab, compact = false }: { fab: Fab; compact?: boolean }) {
  if (fab.kind === "newFlight") return <PlanButton href={fab.href} compact={compact} />;
  return <RequestOrCall fab={fab} compact={compact} />;
}

/**
 * The team's standing shortcut, top right: « Planifier un vol », with a menu
 * beside it for the other thing dispatch plans, a maintenance. It is a pebble
 * with an accent icon, not the accent fill: the fill is kept for the one primary
 * action of the page below, so a view never shows two (UI-05).
 */
function PlanButton({ href, compact }: { href: Route; compact: boolean }) {
  const t = useTranslations("nav");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const item = "ai-trigger hover:bg-surface-muted flex h-9 items-center gap-2.5 rounded-md px-3 text-sm";
  return (
    <div ref={ref} className="relative flex">
      {compact ? (
        // On a phone, one square « + » that opens both choices.
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={t("planCompact")}
          onClick={() => setOpen((o) => !o)}
          className="pebble press hover:bg-surface-muted aria-expanded:bg-surface-muted inline-flex size-9 items-center justify-center rounded-full"
        >
          <AnimatedIcon name="plus" size={18} className="text-accent" />
        </button>
      ) : (
        // One pill: the action on the left, a hairline, then the chevron that opens the menu.
        <div className="pebble press flex h-9 items-stretch rounded-full">
          <a
            href={href}
            className="ai-trigger hover:bg-surface-muted inline-flex items-center gap-2 rounded-l-full pr-3.5 pl-3.5 text-sm font-medium transition-colors duration-150"
          >
            <AnimatedIcon name="plus" size={18} className="text-accent" />
            {t("fabNewFlight")}
          </a>
          <span aria-hidden className="bg-border my-2 w-px shrink-0" />
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={t("planMore")}
            onClick={() => setOpen((o) => !o)}
            className="hover:bg-surface-muted aria-expanded:bg-surface-muted text-muted inline-flex w-9 items-center justify-center rounded-r-full pr-0.5 transition-colors duration-150"
          >
            <ChevronDown
              className={cn("size-4 transition-transform duration-200 ease-out", open && "rotate-180")}
              aria-hidden
            />
          </button>
        </div>
      )}
      {open ? (
        <div
          role="menu"
          className="border-border bg-surface shadow-float absolute top-full right-0 z-40 mt-2 w-60 rounded-lg border p-1.5"
        >
          <a role="menuitem" href={href} className={item}>
            <AnimatedIcon name="planeTakeoff" size={18} />
            {t("planFlight")}
          </a>
          <a role="menuitem" href="/admin/maintenance/new" className={item}>
            <AnimatedIcon name="wrench" size={18} />
            {t("planMaintenance")}
          </a>
        </div>
      ) : null}
    </div>
  );
}

function RequestOrCall({ fab, compact }: { fab: Fab; compact: boolean }) {
  const t = useTranslations("nav");
  const request = useRequestFlight();
  const kind = fab.kind === "request" && !request ? (fab.callHref ? "call" : null) : fab.kind;
  if (!kind) return null;
  const label = kind === "request" ? t("fabRequest") : kind === "call" ? t("fabCall") : t("fabNewFlight");
  // The top bar's standing shortcut: a pebble with an accent icon. The accent fill belongs to the
  // page's own primary action (owner home already offers « Demander un vol » in it).
  const className = cn(
    "ai-trigger pebble press hover:bg-surface-muted inline-flex h-9 items-center justify-center gap-2 rounded-full text-sm font-medium",
    compact ? "w-9" : "px-4",
  );
  const icon = (
    <AnimatedIcon
      name={kind === "request" ? "planeTakeoff" : kind === "call" ? "phone" : "plus"}
      size={18}
      className="text-accent"
    />
  );
  const content = (
    <>
      {icon}
      {compact ? null : <span>{label}</span>}
    </>
  );
  if (kind === "request")
    return (
      <button
        type="button"
        onClick={() => request?.()}
        aria-label={compact ? label : undefined}
        title={label}
        className={className}
      >
        {content}
      </button>
    );
  const href = fab.kind === "request" ? fab.callHref! : fab.href;
  return (
    <a href={href} aria-label={compact ? label : undefined} title={label} className={className}>
      {content}
    </a>
  );
}

/**
 * Phone and tablet bottom tab bar: the four most used destinations plus
 * "More", which opens every destination full screen, with the team below.
 */
export function BottomTabs({
  side,
  badges = {},
  hidden,
  footer,
}: {
  side: Side;
  badges?: Badges;
  hidden?: readonly string[];
  /** Shown at the bottom of the "More" menu (the team and how to reach them). */
  footer?: React.ReactNode;
}) {
  const t = useTranslations("nav");
  const isActive = useIsActive();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const request = useRequestFlight();
  const all = groupsFor(side, hidden).flatMap((g) => g.items);
  // People with few destinations (a company manager) get them as tabs rather than a lone "More".
  const mobile = all.filter((i) => i.mobile);
  const items = (mobile.length >= 2 ? mobile : [...mobile, ...all.filter((i) => !i.mobile)]).slice(0, 4);
  // Owners: the request button sits in the middle, the one action they come for.
  // Logins that can't request get Vols there instead.
  const center = side === "client" ? (request ? "request" : all.find((i) => i.key === "flights")) : null;
  const inTabs = [...items.map((i) => i.key), ...(center && center !== "request" ? [center.key] : [])];
  // What the "More" menu holds that's counted (invoices past due, reports): shown on its tab too.
  const inMore = all.filter((i) => !inTabs.includes(i.key));
  const moreCount = inMore.reduce((n, i) => n + (badges[i.key] ?? 0), 0);
  const moreUrgent = inMore.some((i) => i.key === "invoices" && badges[i.key]);

  // The menu closes on navigation and can't be scrolled behind.
  useEffect(() => {
    document.documentElement.style.overflow = moreOpen ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [moreOpen]);
  const [openedAt, setOpenedAt] = useState(pathname);
  if (moreOpen && openedAt !== pathname) {
    setMoreOpen(false);
    setOpenedAt(pathname);
  }

  const tab =
    "group ai-trigger flex h-15 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted aria-[current=page]:text-text";
  // The tab you are on gets the lime pill; the others stay grey.
  const pill =
    "flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200 group-aria-[current=page]:accent-fill";
  return (
    <>
      {moreOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("more")}
          className="bg-background animate-rise fixed inset-0 z-40 flex flex-col overflow-y-auto px-5 pt-20 pb-28 lg:hidden"
        >
          <MenuList side={side} badges={badges} hidden={[...(hidden ?? []), ...inTabs]} />
          {footer ? <div className="mt-10">{footer}</div> : null}
        </div>
      ) : null}
      <nav
        aria-label={t("label")}
        className="border-border bg-surface/95 fixed inset-x-0 bottom-0 z-50 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      >
        <ul
          className="grid"
          style={{ gridTemplateColumns: `repeat(${items.length + (center ? 2 : 1)}, minmax(0, 1fr))` }}
        >
          {items.map(({ href, key, icon }, i) => (
            <Fragment key={href}>
              {center && i === 2 ? (
                <li>
                  {center === "request" ? (
                    <button type="button" onClick={() => request?.()} className={tab}>
                      <span className="accent-fill flex size-10 items-center justify-center rounded-full">
                        <AnimatedIcon name="planeTakeoff" size={20} />
                      </span>
                      <span>{t("tabs.request")}</span>
                    </button>
                  ) : (
                    <Link
                      href={center.href}
                      aria-current={isActive(center.href) && !moreOpen ? "page" : undefined}
                      className={cn(tab, isActive(center.href) && !moreOpen && "is-active")}
                    >
                      <span className={pill}>
                        <AnimatedIcon name={center.icon} size={20} />
                      </span>
                      <span>{t(`items.${center.key}`)}</span>
                    </Link>
                  )}
                </li>
              ) : null}
              <li>
                <Link
                  href={href}
                  aria-current={isActive(href) && !moreOpen ? "page" : undefined}
                  className={cn(tab, "relative", isActive(href) && !moreOpen && "is-active")}
                >
                  <span className={pill}>
                    <AnimatedIcon name={icon} size={20} />
                  </span>
                  <Count n={badges[key]} item={key} className="absolute top-1.5 left-1/2 ml-2" />
                  <span className="max-w-full truncate px-1">
                    {t.has(`tabs.${key}`) ? t(`tabs.${key}`) : t(`items.${key}`)}
                  </span>
                </Link>
              </li>
            </Fragment>
          ))}
          <li>
            <button
              type="button"
              aria-expanded={moreOpen}
              onClick={() => {
                setOpenedAt(pathname);
                setMoreOpen((o) => !o);
              }}
              className={cn(tab, "relative", moreOpen && "is-active")}
              aria-current={moreOpen ? "page" : undefined}
            >
              <span className={pill}>
                {moreOpen ? (
                  <X className="size-5" strokeWidth={1.75} aria-hidden />
                ) : (
                  <AnimatedIcon name="menu" size={20} />
                )}
              </span>
              {moreOpen ? null : (
                <Count n={moreCount} item="more" urgent={moreUrgent} className="absolute top-1.5 left-1/2 ml-2" />
              )}
              <span>{t("more")}</span>
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
