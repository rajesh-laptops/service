"use client";

import { DemoToggle } from "@/components/feedback/demo-toggle";
import { PageHeader } from "@/components/layouts/page-header";
import { useTranslation } from "@/lib/i18n/provider";

export function WhatsAppHeader() {
  const t = useTranslation();
  return (
    <PageHeader
      title={t("whatsapp.title")}
      description={t("whatsapp.description")}
      actions={<DemoToggle />}
    />
  );
}
