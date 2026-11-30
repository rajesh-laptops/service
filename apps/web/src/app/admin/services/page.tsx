import type { Metadata } from "next";
import { ServicesScreen } from "@/features/services/components/services-screen";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("services.title") };
}

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const { action } = await searchParams;
  return <ServicesScreen openCreate={action === "create"} />;
}
