"use client";

import type { WhatsAppSectionSlug } from "@/config/whatsapp";
import {
  AutomationSection,
  ConfigurationSection,
  ConnectionSection,
  FailedSection,
  HistorySection,
  InboxSection,
  OverviewSection,
  TemplatesSection,
  WebhooksSection,
} from "./sections";

const SECTIONS: Record<WhatsAppSectionSlug, () => React.JSX.Element> = {
  overview: OverviewSection,
  connection: ConnectionSection,
  configuration: ConfigurationSection,
  inbox: InboxSection,
  templates: TemplatesSection,
  automation: AutomationSection,
  history: HistorySection,
  failed: FailedSection,
  webhooks: WebhooksSection,
};

export function WhatsAppSection({ slug }: { slug: WhatsAppSectionSlug }) {
  const Section = SECTIONS[slug];
  return <Section />;
}
