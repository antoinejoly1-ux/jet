import { ChevronLeft, Lock } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ConfirmationSheet, ConfirmationSummary } from "@/components/confirmation/confirmation-sheet";
import { ShareCard } from "@/components/confirmation/share-card";
import { RouteLabel } from "@/components/flights/route-label";
import { CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { ForbiddenError } from "@/lib/auth/policy";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatHours } from "@/lib/format";
import { getOwnerConfirmation } from "@/lib/services/confirmation";
import { NotFoundError } from "@/lib/services/errors";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("confirmation"))("title") };
}

/**
 * The owner's confirmation of one of their flights, after Mercury's invoice page: the
 * confirmation as a clean sheet (exactly what their passengers get), and beside it the
 * summary, the link to send, and the hours only the owner sees.
 */
export default async function OwnerConfirmationPage({ params }: PageProps<"/flights/[id]/confirmation">) {
  const viewer = await requireAccess();
  const { id } = await params;
  const t = await getTranslations("confirmation");
  const format = await getFormatter();
  const locale = await getLocale();
  const {
    confirmation: c,
    hours,
    shareUrl,
  } = await getOwnerConfirmation(db, viewer, id).catch((e) =>
    e instanceof NotFoundError || e instanceof ForbiddenError ? notFound() : Promise.reject(e),
  );
  const date = format.dateTime(c.departsAt, { day: "numeric", month: "long", timeZone: c.fromTimeZone });
  const longDate = format.dateTime(c.departsAt, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: c.fromTimeZone,
  });

  return (
    <>
      <Link
        href={`/flights/${id}` as Route}
        className="text-muted hover:text-text mb-2 -ml-1 inline-flex h-11 items-center gap-1 text-sm"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader
        eyebrow={t("title")}
        title={<RouteLabel from={c.from.icao} to={c.to.icao} codes={false} />}
        description={
          <span className="first-letter:uppercase">
            {longDate} · {c.registration}
          </span>
        }
      />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:order-last">
          <ConfirmationSummary
            c={c}
            phone={env.OPERATOR_PHONE}
            calendarHref={`/flights/${id}/calendar`}
            writeHref="/messages"
          />
          {c.state !== "cancelled" ? <ShareCard url={shareUrl} city={c.to.city} date={date} /> : null}
          {hours ? (
            <section
              aria-labelledby="hours-title"
              className="bg-surface border-border shadow-card rounded-xl border p-5"
            >
              <CardHeader
                id="hours-title"
                title={t("hours.title")}
                actions={
                  <span className="text-muted inline-flex items-center gap-1 text-xs">
                    <Lock className="size-3" aria-hidden />
                    {t("hours.private")}
                  </span>
                }
              />
              <dl className="flex flex-col gap-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">{t("hours.trip")}</dt>
                  <dd className="tabular">{formatHours(hours.trip, locale)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">{t("hours.left")}</dt>
                  <dd className="tabular font-medium">
                    {hours.estimated ? "≈ " : ""}
                    {formatHours(hours.remainingAfter, locale)}
                  </dd>
                </div>
              </dl>
              {hours.annual ? (
                <>
                  <div className="bg-surface-muted mt-4 h-1.5 w-full overflow-hidden rounded-full" aria-hidden>
                    <div
                      className="bg-accent h-full rounded-full"
                      style={{
                        width: `${Math.round(Math.max(0, Math.min(1, hours.remainingAfter / hours.annual)) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="text-muted mt-2 text-[13px]">
                    {t("hours.ofAnnual", { annual: formatHours(hours.annual, locale) })}
                  </p>
                </>
              ) : null}
              {hours.estimated ? <p className="text-muted mt-1 text-[13px]">{t("hours.estimated")}</p> : null}
            </section>
          ) : null}
        </aside>
        <ConfirmationSheet c={c} phone={env.OPERATOR_PHONE} />
      </div>
    </>
  );
}
