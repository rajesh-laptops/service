import {
  ActivityIcon,
  AlertOctagonIcon,
  BotIcon,
  FileTextIcon,
  HistoryIcon,
  LayoutGridIcon,
  MessagesSquareIcon,
  PlugIcon,
  SlidersHorizontalIcon,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@/lib/i18n/types";

export const WHATSAPP_SECTION_SLUGS = [
  "overview",
  "connection",
  "configuration",
  "inbox",
  "templates",
  "automation",
  "history",
  "failed",
  "webhooks",
] as const;
export type WhatsAppSectionSlug = (typeof WHATSAPP_SECTION_SLUGS)[number];

export interface WhatsAppSection {
  slug: WhatsAppSectionSlug;
  labelKey: TranslationKey;
  icon: LucideIcon;
  href: string;
}

const ICONS: Record<WhatsAppSectionSlug, LucideIcon> = {
  overview: LayoutGridIcon,
  connection: PlugIcon,
  configuration: SlidersHorizontalIcon,
  inbox: MessagesSquareIcon,
  templates: FileTextIcon,
  automation: BotIcon,
  history: HistoryIcon,
  failed: AlertOctagonIcon,
  webhooks: ActivityIcon,
};

export const WHATSAPP_SECTIONS: WhatsAppSection[] = WHATSAPP_SECTION_SLUGS.map((slug) => ({
  slug,
  labelKey: `whatsapp.sections.${slug}` as TranslationKey,
  icon: ICONS[slug],
  href: slug === "overview" ? "/admin/whatsapp" : `/admin/whatsapp/${slug}`,
}));

export function isWhatsAppSection(value: string): value is WhatsAppSectionSlug {
  return (WHATSAPP_SECTION_SLUGS as readonly string[]).includes(value);
}
