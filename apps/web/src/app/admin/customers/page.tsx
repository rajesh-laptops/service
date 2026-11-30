import type { Metadata } from "next";
import { CustomersScreen } from "@/features/customers/components/customers-screen";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("customers.title") };
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const { action } = await searchParams;
  return <CustomersScreen openCreate={action === "create"} />;
}
