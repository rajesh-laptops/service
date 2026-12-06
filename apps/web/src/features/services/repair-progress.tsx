"use client";

import type { ServiceStatus } from "@lsc/constants";
import { CheckIcon, PauseCircleIcon, XCircleIcon } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

/** The seven stages a repair moves through, as staff and customers think about it. */
export const REPAIR_STAGES = ["received", "diagnosis", "estimate", "repair", "testing", "ready", "delivered"] as const;
type Stage = (typeof REPAIR_STAGES)[number];

const STAGE_OF: Partial<Record<ServiceStatus, Stage>> = {
  SERVICE_CREATED: "received",
  LAPTOP_RECEIVED: "received",
  INTAKE_COMPLETED: "received",
  ASSIGNED_TO_TECHNICIAN: "received",
  DIAGNOSIS_PENDING: "diagnosis",
  DIAGNOSIS_IN_PROGRESS: "diagnosis",
  DIAGNOSIS_COMPLETED: "diagnosis",
  ESTIMATE_PREPARED: "estimate",
  AWAITING_CUSTOMER_APPROVAL: "estimate",
  APPROVED: "estimate",
  REJECTED: "estimate",
  REPAIR_PENDING: "repair",
  REPAIR_IN_PROGRESS: "repair",
  PARTS_REQUIRED: "repair",
  PARTS_ORDERED: "repair",
  PARTS_RECEIVED: "repair",
  REPAIR_COMPLETED: "repair",
  REOPENED: "repair",
  QUALITY_TESTING: "testing",
  TESTING_FAILED: "testing",
  TESTING_PASSED: "testing",
  READY_FOR_COLLECTION: "ready",
  PAYMENT_PENDING: "ready",
  PARTIALLY_PAID: "ready",
  PAID: "ready",
  DELIVERED: "delivered",
  WARRANTY_ACTIVE: "delivered",
  CLOSED: "delivered",
};

export function stageIndex(status: ServiceStatus, holdFrom?: ServiceStatus | null): number {
  const stage = STAGE_OF[status] ?? (holdFrom ? STAGE_OF[holdFrom] : undefined) ?? "received";
  return REPAIR_STAGES.indexOf(stage);
}

/** Compact, mobile-friendly progress bar for a repair (horizontal steps, scrolls on small phones). */
export function RepairProgress({ status, holdFromStatus }: { status: ServiceStatus; holdFromStatus?: ServiceStatus | null }) {
  const { t } = useI18n();
  const current = stageIndex(status, holdFromStatus);
  const done = status === "DELIVERED" || status === "WARRANTY_ACTIVE" || status === "CLOSED";
  const paused = status === "ON_HOLD";
  const stopped = status === "CANCELLED" || status === "REJECTED";
  return (
    <div className="space-y-2" data-testid="repair-progress">
      {paused || stopped ? (
        <p className={cn("flex items-center gap-1.5 text-xs font-medium", stopped ? "text-destructive" : "text-warning")}>
          {stopped ? <XCircleIcon className="size-3.5" /> : <PauseCircleIcon className="size-3.5" />}
          {t(stopped ? "job.progress.stopped" : "job.progress.onHold")}
        </p>
      ) : null}
      <ol className="scrollbar-thin flex items-start gap-0 overflow-x-auto pb-1">
        {REPAIR_STAGES.map((s, i) => {
          const complete = done || i < current;
          const active = !done && i === current;
          return (
            <li key={s} className="flex min-w-[4.25rem] flex-1 flex-col items-center gap-1.5">
              <div className="flex w-full items-center">
                <span className={cn("h-0.5 flex-1", i === 0 ? "bg-transparent" : complete || active ? "bg-primary" : "bg-border")} />
                <span
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-semibold transition-colors duration-300",
                    complete && "border-primary bg-primary text-primary-foreground",
                    active && !paused && !stopped && "border-primary bg-primary-soft text-primary-soft-foreground ring-4 ring-primary/15",
                    active && (paused || stopped) && "border-warning bg-warning-soft text-warning-soft-foreground",
                    !complete && !active && "border-border bg-card text-muted-foreground",
                  )}
                >
                  {complete ? <CheckIcon className="size-3.5" /> : i + 1}
                </span>
                <span className={cn("h-0.5 flex-1", i === REPAIR_STAGES.length - 1 ? "bg-transparent" : complete ? "bg-primary" : "bg-border")} />
              </div>
              <span className={cn("px-0.5 text-center text-[11px] leading-tight", active ? "font-semibold text-foreground" : "text-muted-foreground")}>
                {t(`job.progress.${s}` as never)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
