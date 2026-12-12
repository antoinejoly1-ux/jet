import { Plus, Search, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FilterPills, Toolbar } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { can } from "@/lib/auth/policy";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listOwnerGroups, type OwnerAccess } from "@/lib/services/owners";
import { OwnerGroupCard } from "./owner-group";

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
  const groups = await listOwnerGroups(db, viewer, { q: query, access });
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
            className="h-9 rounded-md pl-10"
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

      {groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title={query || access ? t("noResults") : t("emptyTitle")}
          body={query ? t("noResultsBody") : access ? t("noResultsFilterBody") : t("emptyBody")}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((g) => (
            <OwnerGroupCard key={g.company?.id ?? g.aircraft[0]?.id ?? "loose"} group={g} canInvite={canInvite} />
          ))}
        </div>
      )}
    </>
  );
}
