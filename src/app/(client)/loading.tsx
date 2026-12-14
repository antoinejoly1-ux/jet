import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * What a client page looks like while it loads, in the pages' own shapes: a
 * title, a row of figure cards and a card of rows. Calm, with no spinner.
 */
export default async function Loading() {
  const t = await getTranslations("common");
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6 sm:gap-8">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-surface border-border shadow-card rounded-xl border p-4 sm:p-5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-3 h-8 w-28" />
            <Skeleton className="mt-2 h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="bg-surface border-border shadow-card rounded-xl border p-5 sm:p-6">
        <Skeleton className="mb-5 h-4 w-36" />
        <div className="divide-border divide-y">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-4 py-3">
              <Skeleton className="size-10 rounded-lg" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3.5 w-1/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
              <Skeleton className="hidden h-5 w-16 rounded-md sm:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
