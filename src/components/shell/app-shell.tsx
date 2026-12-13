import { Eye } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { exitViewAsAction } from "@/app/actions/view-as";
import type { ReactNode } from "react";
import { can, financeOwnerIds } from "@/lib/auth/policy";
import type { Viewer } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { unreadMessageCount } from "@/lib/services/messages";
import { unreadNotificationCount } from "@/lib/services/notification-center";
import { countReportsWaiting } from "@/lib/services/flight-reports";
import { countPendingFlightRequests } from "@/lib/services/flight-requests";
import { countOverdueInvoices } from "@/lib/services/invoices";
import { NotificationBell } from "./bell";
import { LogoHorizontal, Star } from "@/components/brand/logo";
import { TeamReach } from "@/components/brand/team";
import { env } from "@/lib/env";
import { LocaleToggle } from "./locale-toggle";
import { BottomTabs, FloatingAction, Sidebar, type Fab, type Side } from "./nav";
import { CommandPalette } from "./command-palette";
import { SideToggle } from "./side-toggle";
import { UserMenu } from "./user-menu";
import { CONFIRM_FLASHES, readFlash } from "@/lib/flash";
import { telHref } from "@/lib/phone";
import { Toast } from "@/components/ui/toast";

const FINANCE_PAGES = ["finances", "invoices"];
const OWNER_PAGES = ["home", "availability", "flights", "messages", "aircraft"];

/** The Univair horizontal lock-up (star, then UNIVAIR), in the text colour. */
function Brand({ side, compact = false }: { side: Side; compact?: boolean }) {
  return (
    <Link
      href={side === "admin" ? "/admin" : "/"}
      aria-label="Univair Management"
      className="text-text flex min-w-0 items-center rounded-lg px-1 transition-opacity duration-200 ease-out hover:opacity-70 active:opacity-55"
    >
      {compact ? (
        <>
          {/* Narrow phones keep only the star: the top bar's actions need the room. */}
          <Star title="Univair" className="h-[15px] w-auto min-[400px]:hidden" />
          <LogoHorizontal title="Univair" className="hidden h-[18px] w-auto min-[400px]:block" />
        </>
      ) : (
        <LogoHorizontal title="Univair" className="h-[22px] w-auto" />
      )}
    </Link>
  );
}

/**
 * The persistent frame around every signed-in page. Sidebar from 1024px up,
 * bottom tab bar below that. Staff get the Client | Admin toggle in the top bar.
 */
export async function AppShell({ side, viewer, children }: { side: Side; viewer: Viewer; children: ReactNode }) {
  const t = await getTranslations("viewAs");
  const tShell = await getTranslations("shell");
  // The sidebar's badges, like a chat app's: one small count query each, all at once.
  const [messages, notifications, reports, requests, overdue] = await Promise.all([
    unreadMessageCount(db, viewer, side),
    unreadNotificationCount(db, viewer),
    side === "admin" ? countReportsWaiting(db, viewer) : 0,
    side === "admin" ? countPendingFlightRequests(db, viewer) : 0,
    countOverdueInvoices(db, viewer, side),
  ]);
  const badges = { messages, flightReports: reports, flights: requests, invoices: overdue };
  // Members who don't see any owner's finances don't get the finance pages.
  const hidden =
    side !== "client"
      ? [
          // The team only sees the pages their role can use: no dead ends.
          ...(can(viewer, "finance:read") ? [] : ["flightReports", "transactions", "invoices"]),
          ...(can(viewer, "finance:write") ? [] : ["imports"]),
          ...(can(viewer, "team:manage") ? [] : ["settings"]),
        ]
      : [
          ...(financeOwnerIds(viewer).length === 0 ? FINANCE_PAGES : []),
          // Invoicing is for the people who run a holding company's books.
          ...(viewer.managedCompanyIds?.length ? [] : ["billing"]),
          // Someone who only runs a company's books has no aircraft of their own to show.
          ...(!viewer.staffRole && viewer.ownerIds.length === 0 ? OWNER_PAGES : []),
        ];
  const phone = env.OPERATOR_PHONE;
  const fab: Fab | null =
    side === "admin"
      ? viewer.staffRole === "dispatcher" || viewer.staffRole === "admin"
        ? { kind: "newFlight", href: "/admin/flights/new" }
        : null
      : viewer.viewingAs || (!viewer.staffRole && viewer.ownerIds.length === 0)
        ? null
        : { kind: "request", callHref: phone ? telHref(phone) : null };
  const showToggle = Boolean(viewer.staffRole && (viewer.ownerIds.length > 0 || side === "client"));
  const toast = await readFlash();
  const tToast = await getTranslations("toasts");
  return (
    <>
      {viewer.viewingAs ? (
        <div
          role="status"
          className="bg-accent sticky top-0 z-40 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-2 text-sm font-medium text-white"
        >
          <span className="inline-flex items-center gap-2">
            <Eye className="size-4" aria-hidden />
            {t("banner", { name: viewer.viewingAs.ownerName })}
          </span>
          <form action={exitViewAsAction}>
            <button type="submit" className="rounded-md bg-white/15 px-3 py-1 font-semibold hover:bg-white/25">
              {t("exit")}
            </button>
          </form>
        </div>
      ) : null}
      <div data-shell className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
        <Sidebar
          side={side}
          badges={badges}
          hidden={hidden}
          brand={<Brand side={side} />}
          switcher={showToggle ? <SideToggle current={side} /> : null}
        />
        <div className="flex min-w-0 flex-col">
          <header className="border-border bg-background/85 sticky top-0 z-30 flex h-14 items-center gap-3 border-b px-4 backdrop-blur-xl sm:px-6 lg:h-16 lg:px-8">
            {/* The sidebar carries the brand on a desktop; phones and tablets show it here. */}
            <div className="lg:hidden">
              <Brand side={side} compact />
            </div>
            <div className="flex min-w-0 flex-1 items-center">
              {viewer.staffRole && side === "admin" ? <CommandPalette /> : null}
              {side === "client" ? (
                <p className="text-muted hidden truncate text-sm lg:block">{tShell("client")}</p>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              {showToggle ? (
                <div className="w-44 lg:hidden">
                  <SideToggle current={side} />
                </div>
              ) : null}
              {fab ? (
                <div className="hidden lg:block">
                  <FloatingAction fab={fab} />
                </div>
              ) : null}
              {fab?.kind === "newFlight" ? (
                <div className="lg:hidden">
                  <FloatingAction fab={fab} compact />
                </div>
              ) : null}
              <LocaleToggle className="hidden sm:flex" />
              <NotificationBell side={side} unread={notifications} />
              <UserMenu name={viewer.name} email={viewer.email} image={viewer.image} />
            </div>
          </header>
          <main
            id="main"
            className="mx-auto w-full max-w-[1180px] flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-16"
          >
            {children}
          </main>
        </div>
        {toast ? (
          <Toast
            key={toast}
            id={toast}
            message={tToast(toast)}
            closeLabel={tToast("close")}
            variant={CONFIRM_FLASHES.includes(toast) ? "confirm" : "toast"}
          />
        ) : null}
        <BottomTabs side={side} badges={badges} hidden={hidden} footer={side === "client" ? <TeamReach /> : null} />
      </div>
    </>
  );
}
