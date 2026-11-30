import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSettingsSection, SETTINGS_SECTIONS } from "@/config/settings";
import { SettingsSectionView } from "@/features/settings/components/settings-section";
import { getServerTranslator } from "@/lib/i18n/server";

/** Only known sections exist; anything else is a real 404 (not a 200 with not-found UI). */
export const dynamicParams = false;

export function generateStaticParams() {
  return SETTINGS_SECTIONS.map((s) => ({ section: s.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  const { t } = await getServerTranslator();
  const match = SETTINGS_SECTIONS.find((s) => s.slug === section);
  return { title: match ? `${t(match.labelKey)} · ${t("settings.title")}` : t("settings.title") };
}

export default async function SettingsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!isSettingsSection(section)) notFound();
  return <SettingsSectionView slug={section} />;
}
