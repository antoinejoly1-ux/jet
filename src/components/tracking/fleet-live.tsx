"use client";

import { ChevronRight } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { LiveDot } from "@/components/ui/live-dot";
import type { AircraftLive } from "@/lib/services/tracking";
import { aircraftPhoto } from "@/lib/aircraft-photos";
import { cn } from "@/lib/utils";
import { lang } from "@/lib/locale";

const MapCanvas = dynamic(() => import("./map-canvas"), { ssr: false });
const POLL_MS = 20_000;

/**
 * The back office's live view: the map with every aircraft where it is now,
 * and beside it the fleet, what's flying first, each with its photo.
 */
export function FleetLive({ initial, className }: { initial: AircraftLive[]; className?: string }) {
  const t = useTranslations("live");
  const locale = lang(useLocale());
  const router = useRouter();
  const [fleet, setFleet] = useState(initial);

  useEffect(() => {
    const poll = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/live", { cache: "no-store" });
        if (res.ok) setFleet((await res.json()) as AircraftLive[]);
      } catch {
        // Keep the last answer.
      }
    };
    const timer = setInterval(poll, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const airborne = fleet.filter((a) => a.state === "in_flight").length;
  // What's moving first, then what's unavailable, then what's parked, then what we can't see.
  const ORDER = { in_flight: 0, maintenance: 1, on_ground: 2, unknown: 3 } as const;
  const sorted = [...fleet].sort(
    (a, b) => ORDER[a.state] - ORDER[b.state] || a.registration.localeCompare(b.registration),
  );

  return (
    <section
      aria-labelledby="fleet-live"
      className={cn("grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]", className)}
    >
      <div className="border-border bg-surface-sunken shadow-card relative h-64 overflow-hidden rounded-xl border sm:h-80 lg:h-full">
        <MapCanvas
          aircraft={fleet}
          locale={locale}
          label={t("fleetTitle")}
          onSelect={(id) => router.push(`/admin/aircraft/${id}`)}
        />
      </div>
      <div className="border-border bg-surface shadow-card flex flex-col rounded-xl border p-4 lg:h-full lg:min-h-0">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="fleet-live" className="text-[15px] leading-6 font-medium">
            {t("fleetTitle")}
          </h2>
          <p className="text-muted flex items-center gap-2 text-[13px]">
            <LiveDot tone={airborne ? "live" : "muted"} className="size-2" />
            {t("airborneCount", { count: airborne, total: fleet.length })}
          </p>
        </div>
        <ul className="-mx-1 mt-2 flex min-h-0 flex-col gap-0.5 overflow-y-auto px-1">
          {sorted.map((a) => (
            <li key={a.aircraftId}>
              <Link
                href={`/admin/aircraft/${a.aircraftId}`}
                className="group hover:bg-surface-sunken -mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors"
              >
                <span className="bg-surface-muted relative size-10 shrink-0 overflow-hidden rounded-lg">
                  <Image
                    src={a.photoUrl ?? aircraftPhoto(a.model)}
                    unoptimized={Boolean(a.photoUrl)}
                    alt=""
                    fill
                    sizes="40px"
                    className="object-cover"
                  />
                  {a.state === "in_flight" ? (
                    <span className="bg-surface absolute right-0.5 bottom-0.5 flex rounded-full p-0.5">
                      <LiveDot className="size-2" />
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "ring-surface absolute right-1 bottom-1 size-2.5 rounded-full ring-2",
                        a.state === "maintenance" ? "bg-warning" : "bg-muted",
                      )}
                      aria-hidden
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {a.registration} <span className="text-muted font-normal">· {a.model}</span>
                  </span>
                  {a.state === "in_flight" ? (
                    <span className="flex items-center gap-1.5 truncate text-xs">
                      <LiveDot className="size-2" />
                      <span className="text-live font-medium">{t("states.in_flight")}</span>
                      {a.leg ? (
                        <span className="text-muted truncate">
                          · {a.leg.from.icao} → {a.leg.to.icao}
                        </span>
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-muted block truncate text-xs">
                      {a.state === "maintenance"
                        ? t("states.maintenance")
                        : a.place
                          ? t("onGroundAt", { city: a.place.icao })
                          : t("states.unknown")}
                    </span>
                  )}
                </span>
                <ChevronRight
                  className="text-faint size-4 transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.5}
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
