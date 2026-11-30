import {
  BellIcon,
  Building2Icon,
  Clock3Icon,
  KeyRoundIcon,
  LanguagesIcon,
  PaletteIcon,
  PlugZapIcon,
  ShieldCheckIcon,
  SunMoonIcon,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@/lib/i18n/types";

export const SETTINGS_SECTION_SLUGS = [
  "business-profile",
  "branding",
  "working-hours",
  "language",
  "theme",
  "notifications",
  "security",
  "permissions",
  "integrations",
] as const;
export type SettingsSectionSlug = (typeof SETTINGS_SECTION_SLUGS)[number];

/** functional: works now · validation: validates, saving needs auth (Phase 2) · reserved: later phase. */
export type SettingsAvailability =
  | { kind: "functional" }
  | { kind: "validation"; phase: number }
  | { kind: "reserved"; phase: number };

export interface SettingsSection {
  slug: SettingsSectionSlug;
  group: "general" | "preferences" | "system";
  labelKey: TranslationKey;
  descriptionKey: TranslationKey;
  icon: LucideIcon;
  availability: SettingsAvailability;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    slug: "business-profile",
    group: "general",
    labelKey: "settings.sections.businessProfile",
    descriptionKey: "settings.sectionDescriptions.businessProfile",
    icon: Building2Icon,
    availability: { kind: "validation", phase: 2 },
  },
  {
    slug: "branding",
    group: "general",
    labelKey: "settings.sections.branding",
    descriptionKey: "settings.sectionDescriptions.branding",
    icon: PaletteIcon,
    availability: { kind: "reserved", phase: 2 },
  },
  {
    slug: "working-hours",
    group: "general",
    labelKey: "settings.sections.workingHours",
    descriptionKey: "settings.sectionDescriptions.workingHours",
    icon: Clock3Icon,
    availability: { kind: "validation", phase: 2 },
  },
  {
    slug: "language",
    group: "preferences",
    labelKey: "settings.sections.language",
    descriptionKey: "settings.sectionDescriptions.language",
    icon: LanguagesIcon,
    availability: { kind: "functional" },
  },
  {
    slug: "theme",
    group: "preferences",
    labelKey: "settings.sections.theme",
    descriptionKey: "settings.sectionDescriptions.theme",
    icon: SunMoonIcon,
    availability: { kind: "functional" },
  },
  {
    slug: "notifications",
    group: "preferences",
    labelKey: "settings.sections.notifications",
    descriptionKey: "settings.sectionDescriptions.notifications",
    icon: BellIcon,
    availability: { kind: "reserved", phase: 4 },
  },
  {
    slug: "security",
    group: "system",
    labelKey: "settings.sections.security",
    descriptionKey: "settings.sectionDescriptions.security",
    icon: ShieldCheckIcon,
    availability: { kind: "reserved", phase: 2 },
  },
  {
    slug: "permissions",
    group: "system",
    labelKey: "settings.sections.permissions",
    descriptionKey: "settings.sectionDescriptions.permissions",
    icon: KeyRoundIcon,
    availability: { kind: "functional" },
  },
  {
    slug: "integrations",
    group: "system",
    labelKey: "settings.sections.integrations",
    descriptionKey: "settings.sectionDescriptions.integrations",
    icon: PlugZapIcon,
    availability: { kind: "functional" },
  },
];

export function isSettingsSection(value: string): value is SettingsSectionSlug {
  return (SETTINGS_SECTION_SLUGS as readonly string[]).includes(value);
}
