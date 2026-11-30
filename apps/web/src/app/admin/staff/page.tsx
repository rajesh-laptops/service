import type { Metadata } from "next";
import { StaffScreen } from "@/features/staff/components/staff-screen";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("staff.title") };
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const { action } = await searchParams;
  return <StaffScreen openCreate={action === "create"} />;
}
