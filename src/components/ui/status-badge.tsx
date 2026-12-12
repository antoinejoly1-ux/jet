import { useTranslations } from "next-intl";
import { isLiveStatus, statusTone, type StatusKind, type StatusOf } from "@/lib/status";
import { cn } from "@/lib/utils";
import { Badge } from "./badge";
import { LiveDot } from "./live-dot";

/**
 * A status, drawn the same wherever it appears: one tone and one label per state
 * (src/lib/status.ts), and a blinking dot for live states (a flight in the air).
 */
export function StatusBadge<K extends StatusKind>({
  kind,
  status,
  className,
}: {
  kind: K;
  status: StatusOf<K>;
  className?: string;
}) {
  const t = useTranslations("status");
  const live = isLiveStatus(kind, status);
  return (
    <Badge
      tone={statusTone(kind, status)}
      data-status={`${kind}.${String(status)}`}
      className={cn(live && "gap-1.5", className)}
    >
      {live ? <LiveDot className="size-2" /> : null}
      {t(`${kind}.${status}` as never)}
    </Badge>
  );
}
