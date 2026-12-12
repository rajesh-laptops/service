import { GOOGLE_REVIEW_URL } from "@lsc/business-rules";
import { GooglePlaceReviews } from "@/features/public/google-place-reviews";
import { StarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Metadata } from "next";
import { resolveBusinessInfo } from "@/config/business";
import { ReviewShowcase } from "@/features/public/review-showcase";
import { GoogleMark, ReviewsExplorer, Stars } from "@/features/public/reviews";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadCustomerReviewSummary, loadCustomerReviews, loadPublicReviews } from "@/lib/public/content";
import { loadPublicProfile } from "@/lib/public/profile";

export const revalidate = 60;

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
  const aggregateLd =
    data.summary.average !== null && data.summary.rated > 0
      ? {
          "@context": "https://schema.org",
          "@type": "LocalBusiness",
          name: info.businessName,
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: data.summary.average.toFixed(1),
            reviewCount: data.summary.rated,
            bestRating: "5",
            worstRating: "1",
          },
        }
      : null;

  return (
    <>
      {aggregateLd ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(aggregateLd).replace(/</g, "\\u003c") }} />
      ) : null}
      <PageHero eyebrow={t("reviews.eyebrow")} title={t("reviews.title")} description={t("reviews.pageDescription")}>
        <div className="mt-6 flex flex-wrap items-center gap-6">
          {data.summary.average !== null ? (
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-2xs" data-testid="google-summary">
              <GoogleMark className="size-7 shrink-0" />
              <span className="text-4xl font-semibold tabular-nums">{data.summary.average.toFixed(1)}</span>
              <div>
                <Stars rating={Math.round(data.summary.average)} />
                <span className="text-muted-foreground">{t("reviews.basedOn", { count: data.summary.rated })}</span>
              </div>
            </div>
          ) : null}
          {data.summary.rated > 0 ? (
            <ul className="w-full max-w-xs space-y-1" aria-label="Rating breakdown">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = data.summary.distribution[n - 1] ?? 0;
                return (
                  <li key={n} className="flex items-center gap-2 text-xs">
                    <span className="w-6 tabular-nums">{n}★</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-warning" style={{ width: `${Math.round((c / data.summary.rated) * 100)}%` }} /></span>
                    <span className="w-8 text-right tabular-nums text-muted-foreground">{c}</span>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <Button asChild size="lg">
            <a href={GOOGLE_REVIEW_URL} target="_blank" rel="noreferrer" data-testid="write-google-review"><StarIcon className="size-4" /> {t("reviews.writeGoogle")}</a>
          </Button>
        </div>
      </PageHero>
      <Section className="pt-10 sm:pt-12">
        <GooglePlaceReviews className="mb-8" />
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
