"use client";

import { Gauge, MapPin, Mountain, Navigation, PlaneLanding, PlaneTakeoff, Wrench } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FlapCode, FlapRoute } from "@/components/flights/route-codes";
import { LiveDot } from "@/components/ui/live-dot";
import type { AircraftLive } from "@/lib/services/tracking";
import { cn } from "@/lib/utils";
import { lang } from "@/lib/locale";

/** How often the card asks where the aircraft is. The server answers from a 20 s cache. */
const POLL_MS = 15_000;

const MapCanvas = dynamic(() => import("./map-canvas"), { ssr: false });

/** Polls /api/live while the tab is visible, and ticks a clock for "seen 12 s ago" and the ETA. */
function useLive(initial: AircraftLive, side: "client" | "admin") {
  const [live, setLive] = useState(initial);
  // Starts at the server's clock so the first render matches the HTML; ticks from there.
  const [now, setNow] = useState(() => Date.parse(initial.generatedAt));
  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/live/${initial.aircraftId}?side=${side}`, { cache: "no-store" });
        if (res.ok && !stopped) setLive((await res.json()) as AircraftLive);
      } catch {
        // Offline for a moment: keep showing the last answer.
      }
    };
    const timer = setInterval(poll, POLL_MS);
    const clock = setInterval(() => setNow(Date.now()), 1_000);
    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initial.aircraftId, side]);
  return { live, now };
}

function Metric({
  icon: Glyph,
  label,
  value,
  hint,
}: {
  icon: typeof Gauge;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-muted flex items-center gap-1.5 text-xs">
        <Glyph className="size-3.5" strokeWidth={1.75} aria-hidden />
        {label}
      </dt>
      <dd className="tabular mt-1 truncate text-[17px] leading-6 font-normal">
        {value}
        {hint ? <span className="text-muted block text-xs">{hint}</span> : null}
      </dd>
    </div>
  );
}

/**
 * "Where is my plane": the live map in a hairline card, with a status panel
 * floating over its left side (below it on phones). The map is fetched only
 * once this card is on screen.
 */
export function LiveAircraft({
  initial,
  side = "client",
  className,
}: {
  initial: AircraftLive;
  side?: "client" | "admin";
  className?: string;
}) {
  const t = useTranslations("live");
  const format = useFormatter();
  const locale = lang(useLocale());
  const { live, now } = useLive(initial, side);
  const flying = live.state === "in_flight";
  const seenAgo = live.position ? Math.max(0, Math.round((now - Date.parse(live.position.seenAt)) / 1000)) : null;
  const eta = live.leg?.eta ? Date.parse(live.leg.eta) : null;
  const time = (ms: number) =>
    format.dateTime(new Date(ms), { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  const inMinutes = eta ? Math.max(0, Math.round((eta - now) / 60_000)) : null;

  const headline = flying
    ? live.leg
      ? `${live.leg.from.city || live.leg.from.icao} → ${live.leg.to.city || live.leg.to.icao}`
      : live.flightOf === "co_owner" && live.coOwnerName
        ? t("coOwnerFlight", { name: live.coOwnerName })
        : t("inFlight")
    : live.state === "maintenance"
      ? t("inMaintenance")
      : live.place
        ? t("onGroundAt", { city: live.place.city || live.place.icao })
        : t("unknown");

  const status = flying ? (live.stale ? t("signalLost") : t("states.in_flight")) : t(`states.${live.state}`);
  const progress = live.leg ? Math.round(live.leg.progress * 100) : 0;

  return (
    <section
      id="live"
      aria-labelledby={`live-${live.aircraftId}`}
      className={cn(
        "border-border bg-surface shadow-card relative scroll-mt-24 overflow-hidden rounded-xl border",
        className,
      )}
    >
      <div className="bg-surface-sunken relative h-64 sm:h-80 lg:h-[460px]">
        <div className="absolute inset-0">
          <MapCanvas
            aircraft={[live]}
            focusId={live.aircraftId}
            locale={locale}
            insetLeft={380}
            label={`${live.registration} · ${headline}`}
          />
        </div>
      </div>

      <div className="border-border lg:bg-surface lg:shadow-float flex flex-col gap-5 border-t p-5 sm:p-6 lg:absolute lg:top-4 lg:left-4 lg:w-[340px] lg:rounded-xl lg:border lg:p-5">
        <div>
          <p className="text-muted flex items-center gap-2 text-[13px]">
            <LiveDot tone={flying && !live.stale ? "live" : "muted"} className="size-2" />
            <span className={cn(flying && !live.stale && "text-success font-medium")}>{status}</span>
            <span aria-hidden>·</span>
            <span>{live.registration}</span>
          </p>
          <h2
            id={`live-${live.aircraftId}`}
            className="mt-2 text-xl leading-7 font-normal tracking-[-0.01em] text-balance"
          >
            {headline}
          </h2>
          {live.leg ? (
            <p className="text-muted mt-0.5 text-[13px]">
              {live.leg.from.icao} → {live.leg.to.icao}
            </p>
          ) : live.place && !flying ? (
            <p className="text-muted mt-0.5 text-[13px]">{live.place.name}</p>
          ) : null}
        </div>

        {live.leg ? (
          <div>
            <div className="bg-surface-muted relative h-1 rounded-full">
              <div
                className="bg-accent absolute inset-y-0 left-0 rounded-full transition-[width] duration-1000"
                style={{ width: `${progress}%` }}
              />
              <span
                className="bg-surface border-accent absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-[left] duration-1000"
                style={{ left: `${progress}%` }}
                aria-hidden
              />
            </div>
            <div className="text-muted mt-2.5 flex items-center justify-between text-xs" aria-hidden>
              <FlapCode code={live.leg.from.icao} tone="lime" size="sm" />
              <span className="tabular">{progress} %</span>
              <FlapCode code={live.leg.to.icao} tone="lime" size="sm" align="end" />
            </div>
            <p className="sr-only">{t("progress", { percent: progress })}</p>
          </div>
        ) : null}

        {flying && live.position ? (
          <dl className="border-border grid grid-cols-2 gap-x-4 gap-y-4 border-t pt-4">
            <Metric
              icon={Mountain}
              label={t("altitude")}
              value={
                live.position.altitudeFt != null ? t("feet", { value: format.number(live.position.altitudeFt) }) : "—"
              }
            />
            <Metric
              icon={Gauge}
              label={t("speed")}
              value={live.position.groundSpeedKt != null ? t("knots", { value: live.position.groundSpeedKt }) : "—"}
            />
            <Metric
              icon={Navigation}
              label={t("heading")}
              value={live.position.headingDeg != null ? `${live.position.headingDeg}°` : "—"}
            />
            <Metric
              icon={PlaneLanding}
              label={t("arrival")}
              value={eta ? time(eta) : "—"}
              hint={
                inMinutes != null
                  ? t("inDuration", { hours: Math.floor(inMinutes / 60), minutes: inMinutes % 60 })
                  : undefined
              }
            />
          </dl>
        ) : live.nextFlight ? (
          <div className="bg-surface-sunken border-border rounded-lg border p-3.5">
            <p className="text-muted flex items-center gap-1.5 text-xs">
              <PlaneTakeoff className="size-3.5" strokeWidth={1.75} aria-hidden />
              {t("nextFlight")}
            </p>
            <p className="mt-1.5 text-sm font-medium">
              <FlapRoute from={live.nextFlight.fromCode} to={live.nextFlight.toCode} tone="ink" />
            </p>
            <p className="text-muted text-[13px] first-letter:uppercase">
              {format.dateTime(new Date(live.nextFlight.departsAt), {
                weekday: "long",
                day: "numeric",
                month: "long",
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
          </div>
        ) : live.state === "maintenance" ? (
          <p className="text-muted flex items-start gap-2 text-sm">
            <Wrench className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            {t("maintenanceBody")}
          </p>
        ) : live.state === "unknown" ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-muted flex items-start gap-2 text-sm">
              <MapPin className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              {t("unknownBody")}
            </p>
            {side === "client" ? (
              <Link href="/messages" className="text-accent text-sm font-medium underline-offset-4 hover:underline">
                {t("askTeam")}
              </Link>
            ) : null}
          </div>
        ) : (
          <p className="text-muted flex items-start gap-2 text-sm">
            <MapPin className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            {t("parkedBody")}
          </p>
        )}

        {flying && live.stale && seenAgo != null ? (
          <p
            role="status"
            className="border-warning/30 bg-warning/8 text-warning rounded-lg border px-3.5 py-2.5 text-[13px] leading-relaxed"
          >
            {t("staleBody", { minutes: Math.max(1, Math.round(seenAgo / 60)) })}
          </p>
        ) : null}

        <p className="text-muted mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" aria-live="off">
          {seenAgo != null ? (
            <span className="tabular">
              {seenAgo < 60
                ? t("seenSeconds", { seconds: seenAgo })
                : t("seenMinutes", { minutes: Math.round(seenAgo / 60) })}
            </span>
          ) : (
            <span>{t("noSignal")}</span>
          )}
          {live.source && side === "admin" ? (
            <>
              <span aria-hidden>·</span>
              <span>{t(`sources.${live.source}`)}</span>
            </>
          ) : null}
        </p>
      </div>
    </section>
  );
}
