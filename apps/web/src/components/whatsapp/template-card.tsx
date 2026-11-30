"use client";

import { FileTextIcon } from "lucide-react";
import type { WhatsAppTemplate } from "@lsc/shared-types";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useTranslation } from "@/lib/i18n/provider";

const STATUS_TONE = { approved: "success", pending: "warning", rejected: "danger" } as const;

export function TemplateCard({ template }: { template: WhatsAppTemplate }) {
  const t = useTranslation();
  return (
    <Card className="flex flex-col gap-3 p-4" data-testid="template-card">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-success-soft text-success-soft-foreground">
            <FileTextIcon className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-mono text-[13px] font-medium">{template.name}</p>
            <p className="text-xs text-muted-foreground">
              {t(`locales.${template.language}`)} ·{" "}
              {t(`whatsapp.templateCategory.${template.category}`)}
            </p>
          </div>
        </div>
        <Badge tone={STATUS_TONE[template.status]}>
          {t(`whatsapp.templateStatus.${template.status}`)}
        </Badge>
      </div>
      <p
        className="rounded-md bg-muted/60 p-3 text-[13px] leading-relaxed"
        lang={template.language}
      >
        {template.bodyPreview}
      </p>
      <p className="text-xs text-muted-foreground">
        {t("whatsapp.templateVariables", { count: template.variables.length })}
      </p>
    </Card>
  );
}
