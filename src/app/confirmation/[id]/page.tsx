import type { Metadata, Route } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ConfirmationDocument } from "@/components/confirmation/confirmation-document";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ForbiddenError } from "@/lib/auth/policy";
import { getOwnerConfirmation } from "@/lib/services/confirmation";
import { NotFoundError } from "@/lib/services/errors";

const load = async (id: string) => {
  const viewer = await requireAccess();
  const result = await getOwnerConfirmation(db, viewer, id).catch((e) =>
    e instanceof NotFoundError || e instanceof ForbiddenError ? notFound() : Promise.reject(e),
  );
  return { viewer, ...result };
};

export async function generateMetadata({ params }: PageProps<"/confirmation/[id]">): Promise<Metadata> {
  const { confirmation: c } = await load((await params).id);
  const t = await getTranslations("confirmation");
  const format = await getFormatter();
  const date = format.dateTime(c.departsAt, { day: "numeric", month: "long", timeZone: c.fromTimeZone });
  return { title: t("metaTitle", { from: c.from.city, to: c.to.city, date }) };
}

/**
 * The owner's confirmation of one of their flights: the page they keep, and the one they send.
 * Standalone, outside the portal's shell, so it reads like a document rather than a screen.
 */
export default async function OwnerConfirmationPage({ params }: PageProps<"/confirmation/[id]">) {
  const { id } = await params;
  const { viewer, confirmation, hours, shareUrl } = await load(id);
  return (
    <ConfirmationDocument
      doc={confirmation}
      phone={env.OPERATOR_PHONE}
      calendarHref={`/flights/${id}/calendar`}
      owner={{
        firstName: viewer.name.split(" ")[0] || null,
        hours,
        shareUrl,
        flightHref: `/flights/${id}` as Route,
      }}
    />
  );
}
