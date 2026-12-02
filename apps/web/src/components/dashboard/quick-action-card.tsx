import { ChevronRightIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface QuickActionCardProps {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  className?: string;
}

/** A navigational quick action. It opens the relevant module's create flow (which states its own availability). */
export function QuickActionCard({
  href,
  icon: Icon,
  title,
  description,
  className,
}: QuickActionCardProps) {
  return (
    <Link
      href={href}
      className={cn(
        "card-interactive group flex min-w-0 items-center gap-3 rounded-lg border border-border bg-card p-3.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        className,
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-primary/15 bg-primary-soft text-primary-soft-foreground transition-colors duration-150 group-hover:border-brand-accent/25 group-hover:bg-brand-accent-soft group-hover:text-brand-accent-soft-foreground">
        <Icon className="size-[18px]" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold tracking-tight">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{description}</span>
      </span>
      <ChevronRightIcon
        className="size-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-accent"
        aria-hidden="true"
      />
    </Link>
  );
}
