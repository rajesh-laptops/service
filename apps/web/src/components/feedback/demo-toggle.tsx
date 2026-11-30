"use client";

import { FlaskConicalIcon } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import { useDemoMode } from "@/features/demo/demo-mode";
import { useTranslation } from "@/lib/i18n/provider";

/** Opt-in toggle for clearly-labeled demo records. Hidden when demo preview is disabled for the deployment. */
export function DemoToggle() {
  const t = useTranslation();
  const { available, enabled, setEnabled } = useDemoMode();
  if (!available) return null;
  return (
    <Tooltip content={t("demo.toggleDescription")} side="bottom">
      <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-dashed border-border bg-card px-3 text-[13px] font-medium text-muted-foreground shadow-xs">
        <FlaskConicalIcon className="size-4" aria-hidden="true" />
        {t("demo.toggle")}
        <Switch
          checked={enabled}
          data-testid="demo-toggle"
          aria-label={t("demo.toggle")}
          onCheckedChange={(v) => {
            setEnabled(v);
            toast.info(v ? t("demo.enabled") : t("demo.disabled"));
          }}
        />
      </label>
    </Tooltip>
  );
}
