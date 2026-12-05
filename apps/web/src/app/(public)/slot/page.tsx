import type { Metadata } from "next";
import { BookingForm } from "@/features/public/forms";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Book a Laptop Repair Slot in Karimnagar", description: "Book a laptop repair drop-off slot online at Rajesh Laptop Repairs, Karimnagar. Choose a date and time; open daily 10 AM–10 PM.", alternates: { canonical: "/slot" } };
}

export default async function SlotPage({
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
      <PageHero eyebrow={t("booking.eyebrow")} title={t("booking.title")} description={t("booking.description")} />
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
