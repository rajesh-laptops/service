import type { Metadata } from "next";
import { VisitUs } from "@/features/public/business";
import { ContactForm } from "@/features/public/forms";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: { canonical: "/contact" }, title: "Contact Laptop Service Center in Karimnagar", description: "Call, WhatsApp or visit Rajesh Laptop Repairs, Sai Shikara Plaza, Mukarampura, Karimnagar. Open daily 10 AM–10 PM. Directions, phone numbers and enquiry form." };
}

export default async function ContactPage() {
  const { t } = await getServerTranslator();
  const profile = await loadPublicProfile();
  return (
    <>
      <PageHero eyebrow={t("site.nav.contact")} title={t("contact.title")} description={t("contact.description")} />
      <Section className="space-y-10">
        <VisitUs profile={profile} />
        <div className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h2 className="mb-4 font-semibold">{t("contact.formTitle")}</h2>
          <ContactForm />
        </div>
      </Section>
    </>
  );
}
