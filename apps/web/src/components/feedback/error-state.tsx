"use client";

import { AlertTriangleIcon, RotateCwIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export interface ErrorStateProps {
  title?: string;
  description?: ReactNode;
  onRetry?: () => void;
  reference?: string;
  action?: ReactNode;
  className?: string;
}

export function ErrorState({
  title,
  description,
  onRetry,
  reference,
  action,
  className,
}: ErrorStateProps) {
  const t = useTranslation();
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-6 py-14 text-center",
        className,
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-destructive-soft text-destructive">
        <AlertTriangleIcon className="size-5" aria-hidden="true" />
      </div>
      <div className="max-w-md space-y-1">
        <p className="text-[15px] font-semibold">{title ?? t("errors.title")}</p>
        <div className="text-[13px] text-muted-foreground">
          {description ?? t("errors.description")}
        </div>
        {reference ? (
          <p className="pt-1 font-mono text-xs text-muted-foreground">
            {t("errors.reference", { id: reference })}
          </p>
        ) : null}
      </div>
      <div className="mt-1 flex flex-wrap justify-center gap-2">
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RotateCwIcon /> {t("common.retry")}
          </Button>
        ) : null}
        {action}
      </div>
    </div>
  );
}
