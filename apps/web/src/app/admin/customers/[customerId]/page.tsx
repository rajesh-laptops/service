import type { Metadata } from "next";
import { CustomerProfileScreen } from "@/features/customers/components/customer-profile-screen";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("customers.profileTitle") };
}

export default async function CustomerProfilePage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const { customerId } = await params;
  return <CustomerProfileScreen customerId={decodeURIComponent(customerId)} />;
}
