import type { Metadata } from "next";
import { EstimateApprovalClient } from "@/features/public/estimate-approval";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return {
    title: t("approve.title"),
    robots: { index: false, follow: false },
  };
}

export default async function EstimateApprovalPage({ params }: { params: Promise<{ token: string }> }) {
  const { t } = await getServerTranslator();
  const { token } = await params;

  return (
    <>
      <PageHero eyebrow={t("track.estimate")} title={t("approve.title")} description={t("approve.subtitle")} />
      <Section className="max-w-2xl pt-10 sm:pt-12">
        <EstimateApprovalClient token={decodeURIComponent(token)} />
      </Section>
    </>
  );
}
