import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isWhatsAppSection, WHATSAPP_SECTIONS } from "@/config/whatsapp";
import { WhatsAppSection } from "@/features/whatsapp/components/whatsapp-section";
import { getServerTranslator } from "@/lib/i18n/server";

/** Only known sections exist; anything else is a real 404 (not a 200 with not-found UI). */
export const dynamicParams = false;

export function generateStaticParams() {
  return WHATSAPP_SECTIONS.filter((s) => s.slug !== "overview").map((s) => ({ section: s.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  const { t } = await getServerTranslator();
  const match = WHATSAPP_SECTIONS.find((s) => s.slug === section);
  return { title: match ? `${t(match.labelKey)} · ${t("whatsapp.title")}` : t("whatsapp.title") };
}

export default async function WhatsAppSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!isWhatsAppSection(section) || section === "overview") notFound();
  return <WhatsAppSection slug={section} />;
}
