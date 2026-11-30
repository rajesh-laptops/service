import type { Metadata } from "next";
import { ComingSoonScreen } from "@/features/coming-soon-screen";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("nav.items.attendance") };
}

export default function Page() {
  return <ComingSoonScreen moduleId="attendance" />;
}
