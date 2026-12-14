import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Status labels (text mixed toward the body colour so it passes AA on its tint): small, soft-tinted, slightly rounded, as in Mercury's tables. */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs leading-5 font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "bg-surface-muted text-muted",
        success: "bg-success/12 text-[color-mix(in_srgb,var(--success)_72%,var(--text))]",
        info: "bg-info/12 text-[color-mix(in_srgb,var(--info)_72%,var(--text))]",
        warning: "bg-warning/12 text-[color-mix(in_srgb,var(--warning)_72%,var(--text))]",
        danger: "bg-danger/12 text-[color-mix(in_srgb,var(--danger)_72%,var(--text))]",
        /** Brand emphasis (« You »), never a status: statuses use StatusBadge's fixed tones. */
        accent: "bg-accent-soft text-[color-mix(in_srgb,var(--accent)_72%,var(--text))]",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export function Badge({ className, tone, ...props }: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
