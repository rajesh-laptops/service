import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type StatTone = "blue" | "orange" | "green" | "amber" | "navy" | "purple";

const TONE: Record<StatTone, string> = {
  blue: "border-primary/15 bg-primary-soft text-primary-soft-foreground",
  orange: "border-primary/20 bg-primary-soft text-primary-soft-foreground",
  green: "border-success/15 bg-success-soft text-success-soft-foreground",
  amber: "border-warning/20 bg-warning-soft text-warning-soft-foreground",
  navy: "border-border bg-neutral-soft text-neutral-soft-foreground",
  purple: "border-purple/20 bg-purple-soft text-purple-soft-foreground",
};

export interface StatCardProps {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  tone?: StatTone;
  /** Secondary line, e.g. "No records yet". */
  hint?: ReactNode;
  className?: string;
  testId?: string;
}

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "blue",
  hint,
  className,
  testId,
}: StatCardProps) {
  return (
    <Card
      className={cn(
        "animate-card-enter card-interactive min-w-0 p-3.5 sm:p-5",
        className,
      )}
      data-testid={testId}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-xs leading-snug font-medium text-muted-foreground sm:text-[13px]">{label}</p>
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-[10px] border sm:size-9",
            TONE[tone],
          )}
        >
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
      </div>
      <p
        className="mt-2 text-[22px] leading-none sm:mt-2.5 sm:text-[26px] font-semibold tracking-tight text-navy tabular-nums dark:text-foreground"
        data-slot="stat-value"
      >
        {value}
      </p>
      {hint ? <div className="mt-2 text-xs text-muted-foreground">{hint}</div> : null}
    </Card>
  );
}
