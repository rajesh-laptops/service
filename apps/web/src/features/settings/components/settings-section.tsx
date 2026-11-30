"use client";

import { BellIcon, PaletteIcon, ShieldCheckIcon } from "lucide-react";
import { SETTINGS_SECTIONS, type SettingsSectionSlug } from "@/config/settings";
import {
  BusinessProfileSection,
  IntegrationsSection,
  LanguageSection,
  PermissionsSection,
  ReservedSection,
  ThemeSection,
  WorkingHoursSection,
} from "./sections";
import { SettingsPanel } from "./settings-panel";

function Body({ slug }: { slug: SettingsSectionSlug }) {
  switch (slug) {
    case "business-profile":
      return <BusinessProfileSection />;
    case "branding":
      return (
        <ReservedSection icon={PaletteIcon} descriptionKey="settings.reservedItems.branding" />
      );
    case "working-hours":
      return <WorkingHoursSection />;
    case "language":
      return <LanguageSection />;
    case "theme":
      return <ThemeSection />;
    case "notifications":
      return (
        <ReservedSection icon={BellIcon} descriptionKey="settings.reservedItems.notifications" />
      );
    case "security":
      return (
        <ReservedSection icon={ShieldCheckIcon} descriptionKey="settings.reservedItems.security" />
      );
    case "permissions":
      return <PermissionsSection />;
    case "integrations":
      return <IntegrationsSection />;
  }
}

export function SettingsSectionView({ slug }: { slug: SettingsSectionSlug }) {
  const section = SETTINGS_SECTIONS.find((s) => s.slug === slug)!;
  return (
    <SettingsPanel section={section}>
      <Body slug={slug} />
    </SettingsPanel>
  );
}
