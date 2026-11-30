"use client";

import { ComingSoon } from "@/components/feedback/coming-soon";
import { PageContainer } from "@/components/layouts/page-container";
import { PageHeader } from "@/components/layouts/page-header";
import { ALL_NAV_ITEMS } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";

type ModuleId = "calendar" | "attendance" | "finance" | "inventory" | "reports" | "activityLogs";

/** Clearly-labeled placeholder for navigation destinations scheduled in later phases. */
export function ComingSoonScreen({ moduleId }: { moduleId: ModuleId }) {
  const t = useTranslation();
  const item = ALL_NAV_ITEMS.find((i) => i.id === moduleId)!;
  const name = t(item.labelKey);
  return (
    <PageContainer>
      <PageHeader title={name} />
      <ComingSoon
        icon={item.icon}
        moduleName={name}
        phase={item.phase ?? 2}
        description={t(`comingSoon.modules.${moduleId}`)}
      />
    </PageContainer>
  );
}
