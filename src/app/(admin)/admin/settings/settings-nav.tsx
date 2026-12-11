"use client";

import { Code2, ScrollText, ShieldCheck, UserRound, Users, type LucideIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  team: Users,
  audit: ScrollText,
  developers: Code2,
  privacy: ShieldCheck,
  account: UserRound,
};

export type SettingsLink = { href: string; key: keyof typeof ICONS; label: string };

/**
 * The settings' own sections, as in Mercury: a quiet list beside the page on a
 * desktop, a row of pills above it on a phone.
 */
export function SettingsNav({ label, groups }: { label: string; groups: { title: string; links: SettingsLink[] }[] }) {
  const pathname = usePathname();
  const active = (href: string) => (href === "/admin/settings" ? pathname === href : pathname.startsWith(href));
  return (
    <nav aria-label={label}>
      {/* Phone and tablet: one scrolling row. */}
      <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 lg:hidden">
        {groups
          .flatMap((g) => g.links)
          .map((l) => (
            <li key={l.href} className="shrink-0">
              <Link
                href={l.href as Route}
                aria-current={active(l.href) ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
                  active(l.href)
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border bg-surface text-muted hover:text-text",
                )}
              >
                {l.label}
              </Link>
            </li>
          ))}
      </ul>
      {/* Desktop: grouped rows. */}
      <div className="hidden flex-col gap-6 lg:flex">
        {groups.map((g) => (
          <div key={g.title}>
            <p className="text-faint mb-1.5 px-3 text-xs font-medium">{g.title}</p>
            <ul className="flex flex-col gap-0.5">
              {g.links.map((l) => {
                const Icon = ICONS[l.key]!;
                return (
                  <li key={l.href}>
                    <Link
                      href={l.href as Route}
                      aria-current={active(l.href) ? "page" : undefined}
                      className={cn(
                        "flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors",
                        active(l.href)
                          ? "bg-surface-muted text-text font-medium"
                          : "text-muted hover:text-text hover:bg-surface-sunken",
                      )}
                    >
                      <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                      {l.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
