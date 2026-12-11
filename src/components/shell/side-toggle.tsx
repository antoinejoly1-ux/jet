"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { rememberSide } from "@/lib/side";
import { cn } from "@/lib/utils";
import type { Side } from "./nav";

/**
 * Client | Admin switch, shown to staff only. It is a view switch, not a
 * security boundary: the server checks permissions on every request.
 * The last side used is remembered so staff land where they work.
 */
export function SideToggle({ current }: { current: Side }) {
  const t = useTranslations("toggle");
  return (
    <div role="group" aria-label={t("label")} className="bg-surface-muted grid w-full grid-cols-2 rounded-lg p-0.5">
      {(["client", "admin"] as const).map((side) => (
        <Link
          key={side}
          href={side === "admin" ? "/admin" : "/"}
          onClick={() => rememberSide(side)}
          aria-current={current === side ? "page" : undefined}
          className={cn(
            "text-muted hover:text-text flex h-7 items-center justify-center rounded-md px-3 text-[13px] font-medium transition-colors",
            current === side && "bg-surface text-text shadow-card",
          )}
        >
          {t(side)}
        </Link>
      ))}
    </div>
  );
}
