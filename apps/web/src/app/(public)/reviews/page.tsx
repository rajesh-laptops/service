import type { Metadata } from "next";
import { resolveBusinessInfo } from "@/config/business";
import { ReviewShowcase } from "@/features/public/review-showcase";
import { ReviewsExplorer, Stars } from "@/features/public/reviews";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadCustomerReviewSummary, loadCustomerReviews, loadPublicReviews } from "@/lib/public/content";
import { loadPublicProfile } from "@/lib/public/profile";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { alternates: { canonical: "/reviews" }, title: t("reviews.title"), description: t("reviews.pageDescription") };
}

export default async function ReviewsPage() {
  const [{ t }, data, profile, websiteReviews, reviewSummary] = await Promise.all([
    getServerTranslator(),
    loadPublicReviews(),
    loadPublicProfile(),
    loadCustomerReviews(),
    loadCustomerReviewSummary(),
  ]);
  const info = resolveBusinessInfo(profile);
  return (
    <>
      <PageHero eyebrow={t("reviews.eyebrow")} title={t("reviews.title")} description={t("reviews.pageDescription")}>
        {data.summary.average !== null ? (
          <p className="mt-6 flex items-center gap-3 text-sm">
            <span className="text-3xl font-semibold">{data.summary.average.toFixed(1)}</span>
            <Stars rating={Math.round(data.summary.average)} />
            <span className="text-muted-foreground">{t("reviews.basedOn", { count: data.summary.rated })}</span>
          </p>
        ) : null}
      </PageHero>
      <Section className="pt-10 sm:pt-12">
        <ReviewsExplorer reviews={data.reviews} mapUrl={info.mapUrl} />
      </Section>
      <Section tinted>
        <h2 className="text-xl font-semibold">{t("customerReviews.sectionTitle")}</h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">{t("customerReviews.sectionNote")}</p>
        <ReviewShowcase initialReviews={websiteReviews} initialSummary={reviewSummary} />
      </Section>
    </>
  );
}
