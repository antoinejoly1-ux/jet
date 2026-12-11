import { CalendarDays, Info, Phone, Plane, PlaneTakeoff } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RequestFlightButton } from "@/components/flights/request-flight";
import { AvailabilityCalendar } from "@/components/operations/availability-calendar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { isMonth, monthRange } from "@/lib/availability-days";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getAvailability, listOwnerAircraft } from "@/lib/services/availability";
import { zonedDay } from "@/lib/time";
import { telHref } from "@/lib/phone";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("availability") };
}

/** This month, or next month once this one has a week or less left: owners look ahead. */
function defaultMonth() {
  const today = zonedDay(new Date());
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (daysInMonth - d >= 7) return today.slice(0, 7);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export default async function OwnerAvailabilityPage({ searchParams }: PageProps<"/availability">) {
  const viewer = await requireAccess();
  const t = await getTranslations("availability");
  const sp = await searchParams;
  const month = typeof sp.month === "string" && isMonth(sp.month) ? sp.month : defaultMonth();
  const fleet = await listOwnerAircraft(db, viewer);
  const unique = [...new Map(fleet.map((a) => [a.id, a])).values()];
  if (unique.length === 0)
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={CalendarDays} title={t("noAircraftTitle")} body={t("noAircraftBody")} />
      </>
    );

  const chosen = unique.find((a) => a.id === sp.aircraft) ?? unique[0]!;
  const { from, to } = monthRange(month);
  const { periods } = await getAvailability(db, viewer, chosen.id, from, to, { ownerView: true });
  const phone = env.OPERATOR_PHONE;
  const tr = await getTranslations("requestFlight");
  const href = (m: string, aircraft = chosen.id) =>
    `/availability?${new URLSearchParams({ month: m, ...(unique.length > 1 ? { aircraft } : {}) })}`;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            <RequestFlightButton>
              <PlaneTakeoff aria-hidden />
              {tr("open")}
            </RequestFlightButton>
            {phone ? (
              <Button asChild variant="outline">
                <a href={telHref(phone)}>
                  <Phone aria-hidden />
                  {t("callToBook")}
                </a>
              </Button>
            ) : null}
          </>
        }
      />
      {unique.length > 1 ? (
        <nav
          aria-label={t("chooseAircraft")}
          className="bg-surface-muted mb-4 inline-flex flex-wrap gap-1 rounded-full p-1"
        >
          {unique.map((a) => (
            <a
              key={a.id}
              href={href(month, a.id)}
              aria-current={a.id === chosen.id ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors",
                a.id === chosen.id ? "bg-surface text-text shadow-card" : "text-muted hover:text-text",
              )}
            >
              {a.registration}
            </a>
          ))}
        </nav>
      ) : null}
      <Card>
        <p className="text-muted mb-5 flex items-center gap-2 text-[13px]">
          <Plane className="size-3.5" strokeWidth={1.75} aria-hidden />
          <span className="text-text font-medium">{chosen.registration}</span>
          <span aria-hidden>·</span>
          <span>{chosen.model}</span>
        </p>
        <AvailabilityCalendar month={month} periods={periods} hrefFor={(m) => href(m)} requestable />
      </Card>
      <p className="text-muted mt-4 flex items-start gap-2 text-[13px] leading-relaxed">
        <Info className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
        {phone ? t("bookingHint") : t("bookingHintNoPhone")}
      </p>
    </>
  );
}
