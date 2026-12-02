import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  size?: "default" | "compact";
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  size = "default",
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "animate-tab-enter flex flex-col items-center justify-center text-center",
        size === "default" ? "gap-3 px-6 py-14" : "gap-2 px-4 py-8",
        className,
      )}
    >
      {Icon ? (
        <div
          className={cn(
            "flex items-center justify-center rounded-xl border border-border bg-muted/70 text-primary shadow-xs",
            size === "default" ? "size-12" : "size-10",
          )}
        >
          <Icon className={size === "default" ? "size-5" : "size-4"} aria-hidden="true" />
        </div>
      ) : null}
      <div className="max-w-md space-y-1">
        <p
          className={cn(
            "font-semibold tracking-tight text-foreground",
            size === "default" ? "text-[15px]" : "text-sm",
          )}
        >
          {title}
        </p>
        {description ? (
          <div className="text-[13px] leading-relaxed text-muted-foreground">{description}</div>
        ) : null}
      </div>
      {action ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}
