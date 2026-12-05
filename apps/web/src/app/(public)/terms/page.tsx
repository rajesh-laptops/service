import type { Metadata } from "next";
import { LegalPage } from "@/features/public/legal";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { alternates: { canonical: "/terms" }, title: t("legal.terms.title") };
}

export default async function TermsPage() {
  const { t } = await getServerTranslator();
  const profile = await loadPublicProfile();
  return <LegalPage t={t} doc="terms" count={7} businessName={profile?.businessName ?? t("app.name")} />;
}
