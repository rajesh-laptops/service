import type { Metadata } from "next";
import { DealersScreen } from "@/features/dealers/components/dealers-screen";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("dealers.title") };
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const { action } = await searchParams;
  return <DealersScreen openCreate={action === "create"} />;
}
