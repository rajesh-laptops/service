import type { Metadata } from "next";
import { BookingsScreen } from "@/features/bookings/components/bookings-screen";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("bookings.title") };
}

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const { action } = await searchParams;
  return <BookingsScreen openCreate={action === "create"} />;
}
