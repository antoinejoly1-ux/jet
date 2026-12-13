import { Clock3 } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { LogoHorizontal } from "@/components/brand/logo";
import { ConfirmationDocument } from "@/components/confirmation/confirmation-document";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getSharedConfirmation } from "@/lib/services/confirmation";
import { NotFoundError } from "@/lib/services/errors";

const load = (token: string) =>
  getSharedConfirmation(db, token).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));

export async function generateMetadata({ params }: PageProps<"/c/[token]">): Promise<Metadata> {
  const c = await load((await params).token);
  const t = await getTranslations("confirmation");
  if (!c) return { title: t("expired.title") };
  const format = await getFormatter();
  const date = format.dateTime(c.departsAt, { day: "numeric", month: "long", timeZone: c.fromTimeZone });
  return { title: t("metaTitle", { from: c.from.city, to: c.to.city, date }) };
}

/** A confirmation opened from the link an owner sent: no account needed, the signed link is the key. */
export default async function SharedConfirmationPage({ params }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const doc = await load(token);
  if (doc)
    return (
      <ConfirmationDocument
        doc={doc}
        owner={null}
        phone={env.OPERATOR_PHONE}
        calendarHref={doc.state === "confirmed" ? `/c/${token}/calendar` : null}
      />
    );

  const t = await getTranslations("confirmation.expired");
  return (
    <main
      id="main"
      className="bg-background text-text flex min-h-dvh flex-col items-center justify-center px-6 text-center"
    >
      <LogoHorizontal title="Univair Management" className="h-[18px] w-auto" />
      <span
        className="bg-surface-muted text-muted mt-10 flex size-12 items-center justify-center rounded-xl"
        aria-hidden
      >
        <Clock3 className="size-5" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-[-0.02em]">{t("title")}</h1>
      <p className="text-muted mt-2 max-w-sm text-sm leading-relaxed">{t("body")}</p>
    </main>
  );
}
