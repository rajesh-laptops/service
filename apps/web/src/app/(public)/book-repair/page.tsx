import type { Metadata } from "next";
import { BookingForm } from "@/features/public/forms";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("site.bookSlot") };
}

export default async function BookRepairPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; brand?: string }>;
}) {
  const [{ t }, profile, params] = await Promise.all([
    getServerTranslator(),
    loadPublicProfile(),
    searchParams,
  ]);
  const initialCategory = typeof params.category === "string" ? params.category.slice(0, 48) : undefined;
  const initialBrand = typeof params.brand === "string" ? params.brand.slice(0, 48) : undefined;
  return (
    <>
      <PageHero eyebrow={t("site.bookSlot")} title={t("booking.title")} description={t("booking.description")} />
      <Section className="pt-10 sm:pt-12">
        <BookingForm
          maxDaysAhead={profile?.maxDaysAhead ?? 14}
          initialCategory={initialCategory}
          initialBrand={initialBrand}
        />
      </Section>
    </>
  );
}
