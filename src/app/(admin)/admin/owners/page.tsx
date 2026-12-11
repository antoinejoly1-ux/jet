import { MailPlus, Plus, Search, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DataList, DataRow, FilterPills, Toolbar } from "@/components/admin/page-parts";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listOwners, type OwnerAccess } from "@/lib/services/owners";

const ACCESS = ["not_invited", "invited", "active"] as const satisfies readonly OwnerAccess[];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav.items"))("owners") };
}

export default async function OwnersPage({ searchParams }: PageProps<"/admin/owners">) {
  const viewer = await requireStaff();
  const { q, access: accessParam } = await searchParams;
  const query = typeof q === "string" ? q : "";
  const access = ACCESS.find((a) => a === accessParam);
  const t = await getTranslations("owners");
  const rows = await listOwners(db, viewer, { q: query, access });
  const canInvite = can(viewer, "owners:invite");
  const href = (a?: OwnerAccess) =>
    `/admin/owners?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(a ? { access: a } : {}) })}`;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          can(viewer, "owners:write") ? (
            <Button asChild size="sm">
              <Link href="/admin/owners/new">
                <Plus aria-hidden />
                {t("new")}
              </Link>
            </Button>
          ) : null
        }
      />
      {/* Search lives in the URL, so a filtered list can be bookmarked or shared. */}
      <Toolbar>
        <form role="search" className="relative w-full sm:w-80">
          {access ? <input type="hidden" name="access" value={access} /> : null}
          <Search
            className="text-muted pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            name="q"
            type="search"
            defaultValue={query}
            placeholder={t("searchPlaceholder")}
            aria-label={t("search")}
            className="h-9 rounded-full pl-10"
          />
        </form>
        <FilterPills
          label={t("accessFilter")}
          items={[undefined, ...ACCESS].map((a) => ({
            key: a ?? "all",
            href: href(a),
            label: t(`accessFilters.${a ?? "all"}`),
            current: access === a,
          }))}
        />
      </Toolbar>

      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={query || access ? t("noResults") : t("emptyTitle")}
          body={query ? t("noResultsBody") : access ? t("noResultsFilterBody") : t("emptyBody")}
        />
      ) : (
        <DataList
          label={t("title")}
          columns="minmax(0,1.7fr) minmax(0,1fr) 10rem 7.5rem"
          head={[{ label: t("name") }, { label: t("aircraft") }, { label: t("logins") }, { label: "" }]}
        >
          {rows.map((o) => (
            <DataRow key={o.id} className="md:min-h-[60px]">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={o.legalName} image={o.image} className="size-9 text-xs" />
                <div className="min-w-0">
                  {/* The whole row opens the owner; the invite button sits above the link. */}
                  <Link
                    href={`/admin/owners/${o.id}`}
                    className="block truncate font-medium after:absolute after:inset-0"
                  >
                    {o.legalName}
                  </Link>
                  <p className="text-muted truncate text-[13px]">{o.email ?? t(`types.${o.type}`)}</p>
                </div>
              </div>
              <div className="order-last flex basis-full flex-wrap gap-1 pl-12 md:order-none md:basis-auto md:pl-0">
                {o.aircraft.length ? (
                  o.aircraft.map((r) => (
                    <Badge key={r} className="tabular">
                      {r}
                    </Badge>
                  ))
                ) : (
                  <span className="text-faint text-[13px]">{t("noAircraft")}</span>
                )}
              </div>
              <div className="hidden md:block">
                <Badge tone={o.members > 0 ? "success" : o.invited ? "accent" : "neutral"}>
                  {o.members > 0
                    ? t("accounts", { count: o.members })
                    : o.invited
                      ? t("invitationPending")
                      : t("notInvited")}
                </Badge>
              </div>
              <div className="relative z-10 flex shrink-0 justify-end">
                {canInvite && o.members === 0 && !o.invited ? (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`/admin/invitations?owner=${o.id}`}>
                      <MailPlus aria-hidden />
                      {t("invite")}
                    </Link>
                  </Button>
                ) : (
                  <span className="md:hidden">
                    <Badge tone={o.members > 0 ? "success" : o.invited ? "accent" : "neutral"}>
                      {o.members > 0 ? t("accounts", { count: o.members }) : t("invitationPending")}
                    </Badge>
                  </span>
                )}
              </div>
            </DataRow>
          ))}
        </DataList>
      )}
    </>
  );
}
