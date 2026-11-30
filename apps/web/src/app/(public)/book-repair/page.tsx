import type { Metadata } from "next";
import { BookingForm } from "@/features/public/forms";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("site.bookSlot") };
}

export default async function BookRepairPage() {
  const { t } = await getServerTranslator();
  const profile = await loadPublicProfile();
  return (
    <>
      <PageHero eyebrow={t("site.bookSlot")} title={t("booking.title")} description={t("booking.description")} />
      <Section className="pt-10 sm:pt-12">
        <BookingForm maxDaysAhead={profile?.maxDaysAhead ?? 14} />
      </Section>
    </>
  );
}
