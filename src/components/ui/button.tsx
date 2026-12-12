import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Buttons: squared-off with a small radius. `primary` is the one accent action on a view;
 * `secondary` the grey buttons beside it; `outline` a surface button with a hairline.
 */
const buttonVariants = cva(
  "group inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[background-color,color,box-shadow,border-color] duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-foreground shadow-card hover:bg-accent/90",
        secondary: "bg-surface-muted text-text hover:bg-border/70",
        outline: "border border-border bg-surface text-text shadow-card hover:bg-surface-sunken",
        accent: "border border-border bg-surface text-accent shadow-card hover:bg-accent-soft",
        glass: "border border-glass-line bg-white/10 text-white backdrop-blur-md hover:bg-white/20",
        ghost: "text-text hover:bg-surface-muted",
        danger: "bg-danger text-white hover:bg-danger/90",
        link: "h-auto px-0 text-accent underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3.5 text-[13px]",
        md: "h-9 px-4",
        lg: "h-11 px-5 text-[15px]",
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
