import { SERVICES_CATALOG } from "@/config/services-catalog";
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
    "@id": `${SITE_URL}/#business`,
    name: info.businessName,
    alternateName: ["LAPTOPREFIX", "Rajesh Laptop Repair", "Rajesh Laptop Service Center Karimnagar"],
    url: SITE_URL,
    logo: `${SITE_URL}/icons/icon-512.png`,
    image: [`${SITE_URL}/images/hero-chip-level-lab.jpg`, `${SITE_URL}/images/service-screen-display.jpg`],
    hasMap: info.mapUrl,
    telephone: info.phones[0],
    contactPoint: info.phones.map((phone) => ({ "@type": "ContactPoint", telephone: phone, contactType: "customer service", areaServed: "IN", availableLanguage: ["en", "te", "hi"] })),
    priceRange: "₹₹",
    currenciesAccepted: "INR",
    paymentAccepted: "Cash, UPI, Card",
    areaServed: [
      { "@type": "City", name: "Karimnagar" },
      { "@type": "AdministrativeArea", name: "Karimnagar district" },
      { "@type": "State", name: "Telangana" },
    ],
    description:
      "Laptop repair and service center in Karimnagar, Telangana: chip-level motherboard repair, screen, battery, keyboard, charging port, SSD and RAM service for Dell, HP, Lenovo, ASUS, Acer, MSI and Apple MacBook.",
    knowsAbout: ["Laptop repair", "Chip-level motherboard repair", "Laptop screen replacement", "Laptop battery replacement", "MacBook repair", "Data recovery"],
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Laptop repair services",
      itemListElement: SERVICES_CATALOG.map((svc) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: svc.title, url: `${SITE_URL}/services/${svc.slug}` } })),
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: info.streetAddress,
      addressLocality: info.city,
      addressRegion: info.state,
      postalCode: info.pincode,
      addressCountry: "IN",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: info.coordinates.latitude,
      longitude: info.coordinates.longitude,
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

/** Site name for Google results ("LAPTOPREFIX" instead of the bare domain). */
export function WebSiteJsonLd() {
  const data = { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: "Rajesh Laptop Repairs", alternateName: ["Rajesh Laptop Repair", "LAPTOPREFIX", "laptoprefix.in"], url: SITE_URL, inLanguage: ["en-IN", "te-IN", "hi-IN"], publisher: { "@id": `${SITE_URL}/#business` } };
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

/** Schema.org BreadcrumbList for a page trail (names are visible page titles, URLs are site-relative). */
export function BreadcrumbJsonLd({ items }: { items: { name: string; path: string }[] }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: `${SITE_URL}${item.path}` })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}

/** Schema.org BlogPosting for a published article. */
export function BlogPostingJsonLd({ post }: { post: { title: string; excerpt: string; slug: string; coverImage: string | null; authorName: string; publishedAtMs: number; updatedAtMs: number } }) {
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    url: `${SITE_URL}/blog/${post.slug}`,
    mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
    datePublished: new Date(post.publishedAtMs).toISOString(),
    dateModified: new Date(post.updatedAtMs || post.publishedAtMs).toISOString(),
    author: { "@type": "Person", name: post.authorName },
    publisher: { "@type": "Organization", name: BUSINESS_DEFAULTS.name, url: SITE_URL },
    ...(post.coverImage && /^https:\/\//.test(post.coverImage) ? { image: [post.coverImage] } : {}),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
