import type { Metadata } from "next";
import { WhatsAppSection } from "@/features/whatsapp/components/whatsapp-section";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("whatsapp.title") };
}

export default function WhatsAppOverviewPage() {
  return <WhatsAppSection slug="overview" />;
}
