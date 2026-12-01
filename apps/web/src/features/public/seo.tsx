import { BUSINESS_DEFAULTS, resolveBusinessInfo } from "@/config/business";
import type { ServiceCatalogItem, ServiceFaq } from "@/config/services-catalog";
import type { PublicProfile } from "@/lib/public/profile";

export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || BUSINESS_DEFAULTS.website).replace(/\/$/, "");
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function serializeJsonLd(data: Record<string, unknown>) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * Schema.org LocalBusiness + ComputerRepair markup using verified owner details merged with Admin Settings.
 * Never invents geo coordinates, place IDs, or aggregateRating counts.
 */
export function LocalBusinessJsonLd({ profile }: { profile: PublicProfile | null }) {
  const info = resolveBusinessInfo(profile);
  const sameAs = [info.youtubeUrl, info.facebookUrl].filter((u): u is string => Boolean(u));
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["LocalBusiness", "ElectronicsStore"],
    name: info.businessName,
    url: SITE_URL,
    image: `${SITE_URL}/images/hero-chip-level-lab.jpg`,
    hasMap: info.mapUrl,
    telephone: info.phones[0],
    areaServed: { "@type": "City", name: "Karimnagar, Telangana, India" },
    description:
      "Expert laptop repair and chip-level motherboard service in Karimnagar, Telangana for Dell, HP, Lenovo, ASUS, Acer, MSI, and Apple MacBook laptops.",
    address: {
      "@type": "PostalAddress",
      streetAddress: info.streetAddress,
      addressLocality: info.city,
      addressRegion: info.state,
      postalCode: info.pincode,
      addressCountry: "IN",
    },
    openingHoursSpecification: info.workingHours
      .filter((h) => h.open)
      .map((h) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: `https://schema.org/${DAYS[h.day]}`,
        opens: h.from,
        closes: h.to,
      })),
    brand: BUSINESS_DEFAULTS.brands.map((name) => ({ "@type": "Brand", name })),
  };
  if (info.email) data.email = info.email;
  if (sameAs.length) data.sameAs = sameAs;

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}

export function ServiceJsonLd({ service }: { service: ServiceCatalogItem }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: service.title,
    description: service.summary,
    url: `${SITE_URL}/services/${service.slug}`,
    areaServed: "Karimnagar, Telangana, India",
    provider: {
      "@type": "LocalBusiness",
      name: BUSINESS_DEFAULTS.name,
      url: SITE_URL,
    },
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}

export function FaqJsonLd({ faqs }: { faqs: readonly ServiceFaq[] }) {
  if (!faqs.length) return null;
  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer,
      },
    })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
