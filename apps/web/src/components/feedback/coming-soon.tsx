"use client";

import { ArrowLeftIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTranslation } from "@/lib/i18n/provider";
import { PhaseBadge } from "./phase-badge";

export function ComingSoon({
  icon: Icon,
  moduleName,
  description,
  phase,
}: {
  icon: LucideIcon;
  moduleName: string;
  description: string;
  phase: number;
}) {
  const t = useTranslation();
  return (
    <Card
      data-testid="coming-soon"
      className="flex flex-col items-center gap-4 px-6 py-16 text-center"
    >
      <div className="flex size-14 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
        <Icon className="size-6" aria-hidden="true" />
      </div>
      <PhaseBadge phase={phase} />
      <div className="max-w-lg space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("comingSoon.title", { module: moduleName, phase })}
        </h2>
        <p className="text-sm text-muted-foreground">{t("comingSoon.description")}</p>
      </div>
      <div className="w-full max-w-lg rounded-lg border border-dashed border-border bg-muted/40 px-4 py-3 text-left">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t("comingSoon.plannedFeatures")}
        </p>
        <p className="mt-1 text-sm">{description}</p>
      </div>
      <Button asChild variant="outline" size="sm">
        <Link href="/admin/dashboard">
          <ArrowLeftIcon /> {t("common.goToDashboard")}
        </Link>
      </Button>
    </Card>
  );
}
