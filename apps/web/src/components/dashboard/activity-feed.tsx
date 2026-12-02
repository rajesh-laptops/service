"use client";

import { ActivityIcon, type LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { cn } from "@/lib/utils";

export interface ActivityItem {
  id: string;
  icon: LucideIcon;
  title: string;
  meta: string;
  tone?: "blue" | "orange" | "green" | "amber" | "red" | "neutral";
}

const TONE = {
  blue: "bg-primary-soft text-primary-soft-foreground",
  orange: "bg-brand-accent-soft text-brand-accent-soft-foreground",
  green: "bg-success-soft text-success-soft-foreground",
  amber: "bg-warning-soft text-warning-soft-foreground",
  red: "bg-destructive-soft text-destructive-soft-foreground",
  neutral: "bg-neutral-soft text-neutral-soft-foreground",
} as const;

export function ActivityFeed({
  items,
  emptyTitle,
  emptyDescription,
}: {
  items: ActivityItem[];
  emptyTitle: string;
  emptyDescription?: string;
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        size="compact"
        icon={ActivityIcon}
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }
  return (
    <ol className="relative space-y-4" data-testid="activity-feed">
      {items.map((item, index) => {
        const Icon = item.icon;
        return (
          <li key={item.id} className="relative flex gap-3">
            {index < items.length - 1 ? (
              <span
                aria-hidden="true"
                className="absolute top-9 bottom-[-12px] left-4 w-px bg-border"
              />
            ) : null}
            <span
              className={cn(
                "relative flex size-8 shrink-0 items-center justify-center rounded-full border border-border/50",
                TONE[item.tone ?? "neutral"],
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="text-[13px] leading-snug font-medium">{item.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{item.meta}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
