"use client";

import { CheckCircle2Icon, ClockIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useTranslation } from "@/lib/i18n/provider";

/** Marks a control or section as functional now, or reserved for a later phase. */
export function PhaseBadge({ phase }: { phase?: number }) {
  const t = useTranslation();
  if (phase === undefined) {
    return (
      <Badge tone="success">
        <CheckCircle2Icon aria-hidden="true" /> {t("common.functional")}
      </Badge>
    );
  }
  return (
    <Badge tone="outline">
      <ClockIcon aria-hidden="true" /> {t("common.phaseLabel", { phase })}
    </Badge>
  );
}
