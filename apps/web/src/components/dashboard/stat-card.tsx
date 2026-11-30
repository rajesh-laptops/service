import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type StatTone = "blue" | "green" | "amber" | "navy";

const TONE: Record<StatTone, string> = {
  blue: "bg-primary-soft text-primary-soft-foreground",
  green: "bg-success-soft text-success-soft-foreground",
  amber: "bg-warning-soft text-warning-soft-foreground",
  navy: "bg-neutral-soft text-neutral-soft-foreground",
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
    <Card className={cn("p-5", className)} data-testid={testId}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-[10px]",
            TONE[tone],
          )}
        >
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
      </div>
      <p
        className="mt-2 text-[28px] leading-none font-semibold tracking-tight tabular-nums"
        data-slot="stat-value"
      >
        {value}
      </p>
      {hint ? <div className="mt-2 text-xs text-muted-foreground">{hint}</div> : null}
    </Card>
  );
}
