"use client";

import { PageHeader } from "@/components/layouts/page-header";
import { useTranslation } from "@/lib/i18n/provider";

export function SettingsHeader() {
  const t = useTranslation();
  return <PageHeader title={t("settings.title")} description={t("settings.description")} />;
}
