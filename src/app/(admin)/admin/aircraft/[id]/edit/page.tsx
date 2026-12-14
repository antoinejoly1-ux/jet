import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AircraftForm } from "@/components/admin/aircraft-form";
import { BackLink, FormPage } from "@/components/admin/page-parts";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getAircraft } from "@/lib/services/aircraft";
import { NotFoundError } from "@/lib/services/errors";
import { listHoldingCompanyOptions } from "@/lib/services/holding-companies";
import { updateAircraftAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("aircraft"))("editTitle") };
}

export default async function EditAircraftPage({ params }: PageProps<"/admin/aircraft/[id]/edit">) {
  const viewer = await requireStaff();
  const { id } = await params;
  if (!can(viewer, "fleet:write")) redirect(`/admin/aircraft/${id}`);
  const t = await getTranslations("aircraft");
  const [detail, holdingCompanies] = await Promise.all([
    getAircraft(db, viewer, id).catch((e) => (e instanceof NotFoundError ? notFound() : Promise.reject(e))),
    listHoldingCompanyOptions(db, viewer),
  ]);
  return (
    <FormPage>
      <div className="mb-3">
        <BackLink href={`/admin/aircraft/${id}`}>{detail.aircraft.registration}</BackLink>
      </div>
      <PageHeader title={t("editTitle")} description={detail.aircraft.registration} />
      <AircraftForm
        action={updateAircraftAction.bind(null, id)}
        defaults={detail.aircraft}
        holdingCompanies={holdingCompanies}
        cancelHref={`/admin/aircraft/${id}`}
      />
    </FormPage>
  );
}
