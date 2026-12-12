import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Buttons are full pills, after the reference nav. `primary` is the one accent action on a view,
 * filled with the lime gradient and near-black type; `secondary` and `outline` are dark "pebbles"
 * whose icons sit in grey until hovered.
 */
const buttonVariants = cva(
  "group inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-[background-color,color,box-shadow,border-color,filter] duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "accent-fill font-semibold hover:brightness-105 active:brightness-95",
        secondary: "pebble hover:bg-surface-muted [&_svg]:text-muted [&:hover_svg]:text-text",
        outline: "pebble hover:bg-surface-muted [&_svg]:text-muted [&:hover_svg]:text-text",
        accent: "pebble text-accent hover:bg-accent-soft",
        glass: "border border-glass-line bg-white/10 text-white backdrop-blur-md hover:bg-white/20",
        ghost: "text-text hover:bg-surface-muted [&_svg]:text-muted [&:hover_svg]:text-text",
        danger: "bg-danger text-white hover:bg-danger/90",
        link: "h-auto px-0 text-accent underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-4 text-[13px]",
        md: "h-9 px-4.5",
        lg: "h-11 px-6 text-[15px]",
        icon: "size-9",
      },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0" }],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { buttonVariants };
