import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs font-medium transition-colors duration-150 [&_svg]:size-3",
  {
    variants: {
      tone: {
        neutral: "border-border/70 bg-neutral-soft text-neutral-soft-foreground",
        info: "border-primary/15 bg-primary-soft text-primary-soft-foreground",
        accent: "border-brand-accent/20 bg-brand-accent-soft text-brand-accent-soft-foreground",
        success: "border-success/20 bg-success-soft text-success-soft-foreground",
        warning: "border-warning/25 bg-warning-soft text-warning-soft-foreground",
        danger: "border-destructive/20 bg-destructive-soft text-destructive-soft-foreground",
        outline: "border-border bg-transparent text-muted-foreground",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export function Badge({
  className,
  tone,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props} />;
}
