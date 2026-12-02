import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type StatTone = "blue" | "orange" | "green" | "amber" | "navy";

const TONE: Record<StatTone, string> = {
  blue: "border-primary/15 bg-primary-soft text-primary-soft-foreground",
  orange: "border-brand-accent/20 bg-brand-accent-soft text-brand-accent-soft-foreground",
  green: "border-success/15 bg-success-soft text-success-soft-foreground",
  amber: "border-warning/20 bg-warning-soft text-warning-soft-foreground",
  navy: "border-border bg-neutral-soft text-neutral-soft-foreground",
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
        "p-5 transition-[border-color,box-shadow] duration-150 hover:border-border/80 hover:shadow-card-hover",
        className,
      )}
      data-testid={testId}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-[10px] border",
            TONE[tone],
          )}
        >
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
      </div>
      <p
        className="mt-2.5 text-[28px] leading-none font-semibold tracking-tight tabular-nums"
        data-slot="stat-value"
      >
        {value}
      </p>
      {hint ? <div className="mt-2 text-xs text-muted-foreground">{hint}</div> : null}
    </Card>
  );
}
