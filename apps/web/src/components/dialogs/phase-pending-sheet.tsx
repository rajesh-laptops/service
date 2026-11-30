"use client";

import { ClockIcon } from "lucide-react";
import { PhaseBadge } from "@/components/feedback/phase-badge";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/provider";
import { DetailDrawer } from "./detail-drawer";

/** Honest placeholder for a create flow that is scheduled for a later phase. */
export function PhasePendingSheet({
  open,
  onOpenChange,
  title,
  description,
  phase,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  phase: number;
}) {
  const t = useTranslation();
  return (
    <DetailDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      testId="phase-pending-sheet"
      footer={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("common.close")}
        </Button>
      }
    >
      <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-border bg-muted/40 px-6 py-10 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
          <ClockIcon className="size-5" aria-hidden="true" />
        </span>
        <PhaseBadge phase={phase} />
        <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      </div>
    </DetailDrawer>
  );
}
