import { BUSINESS_DEFAULTS } from "@/config/business";
import type { PublicProfile } from "@/lib/public/profile";

export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://rajeshlaptoprepairs.co.in").replace(/\/$/, "");
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * schema.org LocalBusiness markup built only from the configured business profile. Fields that are
 * not configured are omitted; no ratings are self-declared.
 */
export function LocalBusinessJsonLd({ profile }: { profile: PublicProfile | null }) {
  const p = profile?.configured ? profile : null;
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["LocalBusiness", "ElectronicsStore"],
    name: p?.businessName ?? BUSINESS_DEFAULTS.name,
    url: SITE_URL,
    hasMap: p?.mapUrl ?? BUSINESS_DEFAULTS.mapUrl,
    description: "Laptop repair, chip-level service and refurbished laptops for Dell, HP, Lenovo, ASUS, Acer, MSI and MacBook.",
    brand: BUSINESS_DEFAULTS.brands.map((name) => ({ "@type": "Brand", name })),
    priceRange: "₹₹",
  };
  if (p?.phone) data.telephone = `+91${p.phone.replace(/[^\d]/g, "").slice(-10)}`;
  if (p?.email) data.email = p.email;
  if (p?.address) {
    data.address = { "@type": "PostalAddress", streetAddress: p.streetAddress, addressLocality: p.city, addressRegion: p.state, postalCode: p.pincode, addressCountry: "IN" };
  }
  if (p?.workingHours?.length) {
    data.openingHoursSpecification = p.workingHours.filter((h) => h.open).map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${DAYS[h.day]}`, opens: h.from, closes: h.to }));
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
