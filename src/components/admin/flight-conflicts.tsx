"use client";

import { CalendarX2, Plane, TriangleAlert, UserRound, Wrench, type LucideIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ConflictView } from "@/app/(admin)/admin/flights/actions";
import { OPERATOR_TIME_ZONE, zonedDay } from "@/lib/time";

const ICON: Record<ConflictView["kind"], LucideIcon> = {
  flight: Plane,
  pilot: UserRound,
  maintenance: Wrench,
  block: CalendarX2,
};

/**
 * What already holds the aircraft or the pilot around the time being planned,
 * as a calm amber note under the schedule: each clash on its own line with its
 * times, then what saving anyway means. Nothing is refused.
 */
export function FlightConflicts({ conflicts, registration }: { conflicts: ConflictView[]; registration?: string }) {
  const t = useTranslations("flights.conflicts");
  const format = useFormatter();
  if (conflicts.length === 0) return null;
  const at = (iso: string, withDay: boolean) =>
    format.dateTime(new Date(iso), {
      ...(withDay ? { weekday: "short", day: "numeric", month: "short" } : {}),
      hour: "numeric",
      minute: "2-digit",
      timeZone: OPERATOR_TIME_ZONE,
    });
  const span = (c: ConflictView) => {
    if (!c.endsAt) return t("from", { when: at(c.startsAt, true) });
    const sameDay = zonedDay(new Date(c.startsAt)) === zonedDay(new Date(c.endsAt));
    return `${at(c.startsAt, true)} – ${at(c.endsAt, !sameDay)}`;
  };
  const pilotOnly = conflicts.every((c) => c.kind === "pilot");

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-warning/35 bg-warning/8 animate-rise flex flex-col gap-3 rounded-xl border p-4 sm:p-5"
    >
      <p className="flex items-start gap-2.5 text-sm font-medium">
        <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{pilotOnly ? t("titlePilot") : registration ? t("title", { registration }) : t("titleAircraft")}</span>
      </p>
      <ul className="flex flex-col gap-2 pl-[26px]">
        {conflicts.map((c) => {
          const Icon = ICON[c.kind];
          return (
            <li key={`${c.kind}-${c.id}`} className="flex items-start gap-2.5 text-[13px] leading-snug">
              <Icon className="text-muted mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span className="min-w-0">
                <span className="text-text">
                  {c.kind === "flight"
                    ? t("flight", { route: c.label ?? "" })
                    : c.kind === "pilot"
                      ? t("pilot", {
                          name: c.pilotName ?? "",
                          registration: c.registration ?? "",
                          route: c.label ?? "",
                        })
                      : c.kind === "maintenance"
                        ? t("maintenance", { title: c.label ?? "" })
                        : t(c.label === "maintenance" ? "blockMaintenance" : "block")}
                </span>
                <span className="text-muted tabular block first-letter:uppercase">{span(c)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-muted pl-[26px] text-[13px]">{t("canSave")}</p>
    </div>
  );
}
