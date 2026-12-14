import { getTranslations } from "next-intl/server";
import { Skeleton } from "./skeleton";

/**
 * What a page looks like while it loads, in the shape of a Mercury page: a title,
 * a row of stat cards and a table card. Calm, with no spinner.
 */
export async function PageSkeleton({ hero = false }: { hero?: boolean }) {
  const t = await getTranslations("common");
  const card = "bg-surface border-border shadow-card rounded-xl border";
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-3.5 w-40" />
        <Skeleton className="h-8 w-2/3 max-w-md" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${card} flex flex-col gap-3 p-4 sm:p-5`}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-28" />
          </div>
        ))}
      </div>
      {hero ? <Skeleton className="h-[280px] rounded-xl lg:h-[360px]" /> : null}
      <div className={`${card} divide-border divide-y`}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex h-14 items-center gap-4 px-5">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="ml-auto h-3 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
