import { ChevronRight, MessageCircle, Phone } from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { team } from "@/lib/imagery";
import { formatPhone, telHref } from "@/lib/phone";

/** The people named on the card: the three owners and passengers reach first. */
const FIRST = team.slice(0, 3);

/**
 * "Talk with the team", as on sign-in: the people who answer, by face and name, then a call and
 * (for owners) a message. Replaces the bare "call dispatch" buttons.
 */
export async function TeamCard({ phone, writeHref }: { phone: string; writeHref?: Route }) {
  const t = await getTranslations("confirmation.team");
  const locale = await getLocale();
  if (!phone && !writeHref) return null;
  const names = new Intl.ListFormat(locale, { type: "conjunction" }).format(
    FIRST.map((person) => person.name.split(" ")[0]!),
  );

  return (
    <section aria-labelledby="team-title" className="bg-surface border-border shadow-card rounded-xl border p-5">
      <div className="flex -space-x-2.5" aria-hidden>
        {team.map((person) => (
          <Image
            key={person.key}
            src={person.photo}
            alt=""
            width={40}
            height={40}
            className="ring-surface size-10 rounded-full object-cover ring-2"
          />
        ))}
      </div>
      <h2 id="team-title" className="mt-4 text-[15px] leading-6 font-medium">
        {t("title")}
      </h2>
      <p className="text-muted mt-1 text-[13px] leading-relaxed">{t("body", { names })}</p>
      <div className="mt-4 flex flex-col gap-2">
        {phone ? (
          <a
            href={telHref(phone)}
            className="group pebble hover:bg-surface-muted flex items-center gap-3 rounded-lg py-2 pr-3 pl-2"
          >
            <span className="accent-fill flex size-7 shrink-0 items-center justify-center rounded-full">
              <Phone className="size-3.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[13px] font-medium">{t("call")}</span>
              <span className="text-muted tabular block text-[13px]">{formatPhone(phone, locale)}</span>
            </span>
            <ChevronRight className="text-muted group-hover:text-text size-4 shrink-0" aria-hidden />
          </a>
        ) : null}
        {writeHref ? (
          <Link
            href={writeHref}
            className="group pebble hover:bg-surface-muted flex items-center gap-3 rounded-lg py-2 pr-3 pl-2"
          >
            <span className="bg-surface-muted text-muted flex size-7 shrink-0 items-center justify-center rounded-full">
              <MessageCircle className="size-3.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[13px] font-medium">{t("write")}</span>
              <span className="text-muted block text-[13px]">{t("writeHint")}</span>
            </span>
            <ChevronRight className="text-muted group-hover:text-text size-4 shrink-0" aria-hidden />
          </Link>
        ) : null}
      </div>
    </section>
  );
}
