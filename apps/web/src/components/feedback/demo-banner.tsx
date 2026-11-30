"use client";

import { FlaskConicalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDemoMode } from "@/features/demo/demo-mode";
import { useTranslation } from "@/lib/i18n/provider";

export function DemoBanner() {
  const t = useTranslation();
  const { enabled, setEnabled } = useDemoMode();
  if (!enabled) return null;
  return (
    <div
      role="status"
      data-testid="demo-banner"
      className="flex flex-col gap-3 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-warning-soft-foreground sm:flex-row sm:items-center"
    >
      <FlaskConicalIcon className="size-4 shrink-0" aria-hidden="true" />
      <p className="flex-1 text-[13px]">
        <span className="font-semibold">{t("demo.bannerTitle")}:</span>{" "}
        {t("demo.bannerDescription")}
      </p>
      <Button
        size="sm"
        variant="outline"
        className="self-start sm:self-auto"
        onClick={() => setEnabled(false)}
      >
        {t("demo.turnOff")}
      </Button>
    </div>
  );
}
