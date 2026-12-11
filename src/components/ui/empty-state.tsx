import type { LucideIcon } from "lucide-react";
import type { StaticImageData } from "next/image";
import type { ReactNode } from "react";

/**
 * Says what will appear here and when, instead of leaving a blank area: an
 * icon in a soft circle, a short title and one line, as in Mercury. (`image`
 * is accepted for older callers and no longer shown: no photos inside the app.)
 */
export function EmptyState({
  icon: Glyph,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
  image?: StaticImageData;
}) {
  return (
    <div className="bg-surface border-border shadow-card flex flex-col items-center rounded-xl border px-6 py-14 text-center">
      <div className="bg-surface-muted text-muted mb-4 flex size-11 items-center justify-center rounded-full">
        <Glyph className="size-5" strokeWidth={1.75} aria-hidden />
      </div>
      <h2 className="text-[15px] font-medium">{title}</h2>
      <p className="text-muted mt-1 max-w-sm text-sm leading-relaxed">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
