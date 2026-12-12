import { INTRO_GATE_SCRIPT } from "@/features/public/laptop-intro/gate";
import "@fontsource-variable/inter";
import "@fontsource/noto-sans-telugu/400.css";
import "@fontsource/noto-sans-telugu/500.css";
import "@fontsource/noto-sans-telugu/600.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/500.css";
import "@fontsource/noto-sans-devanagari/600.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppProviders } from "@/components/providers/app-providers";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { SITE_URL } from "@/features/public/seo";
import { getServerTranslator } from "@/lib/i18n/server";
import { THEME_INIT_SCRIPT } from "@/lib/theme/config";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  const title = "Rajesh Laptop Repairs | Laptop Repair & Service Center in Karimnagar";
  const description =
    "Trusted laptop repair and service center in Karimnagar, Telangana. Chip-level motherboard, screen, battery, keyboard and SSD repairs for all brands. Open daily 10 AM–10 PM.";
  return {
    title: { default: title, template: `%s · ${t("app.name")}` },
    description,
    applicationName: t("app.name"),
    appleWebApp: { capable: true, title: t("app.shortName"), statusBarStyle: "default" },
    formatDetection: { telephone: false },
    metadataBase: new URL(SITE_URL),
    // Canonical URLs are set per page (a site-wide "/" would mark every page as a copy of the home page).
    keywords: [
      "laptop repair Karimnagar",
      "laptop service center Karimnagar",
      "best laptop repair in Karimnagar",
      "laptop repair shop near me Karimnagar",
      "laptop service center Telangana",
      "best laptop repair Telangana",
      "LAPTOPREFIX",
      "chip level laptop repair Karimnagar",
      "Rajesh Laptop Repairs",
      "motherboard repair Karimnagar",
      "Dell laptop repair Karimnagar",
      "HP laptop repair Karimnagar",
      "Lenovo laptop repair Karimnagar",
      "MacBook repair Karimnagar",
      "laptop screen replacement Karimnagar",
      "laptop battery replacement Karimnagar",
      "SSD RAM upgrade Karimnagar",
      "refurbished laptops Karimnagar",
      "second hand laptops Karimnagar",
      "used laptops for sale Karimnagar",
      "laptop keyboard replacement Karimnagar",
      "laptop hinge repair Karimnagar",
      "laptop water damage repair Karimnagar",
      "laptop overheating fan cleaning Karimnagar",
      "laptop not turning on repair Karimnagar",
      "laptop data recovery Karimnagar",
      "laptop charger and adapter Karimnagar",
      "Windows installation laptop Karimnagar",
      "gaming laptop repair Karimnagar",
      "Asus laptop repair Karimnagar",
      "Acer laptop repair Karimnagar",
      "Apple MacBook service Karimnagar",
      "laptop repair Jagtial",
      "laptop repair Peddapalli",
      "laptop repair Sircilla",
      "laptop repair Siddipet",
      "laptop repair Godavarikhani",
      "laptop repair Manthani",
      "laptop service center near me",
      "laptop repair near me",
    ],
    openGraph: {
      type: "website",
      siteName: t("app.name"),
      title,
      description,
      url: SITE_URL,
      locale: "en_IN",
      images: [{ url: "/brand/og.jpg", width: 1200, height: 630, alt: "Rajesh Laptop Repairs — laptop repair and service center in Karimnagar" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/brand/og.jpg"],
    },
    other: {
      "geo.region": "IN-TG",
      "geo.placename": "Karimnagar, Telangana",
      "geo.position": `${BUSINESS_DEFAULTS.coordinates.latitude};${BUSINESS_DEFAULTS.coordinates.longitude}`,
      ICBM: BUSINESS_DEFAULTS.coordinatesLabel,
    },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
    // Search Console / Bing Webmaster ownership (HTML tag method); set the codes in Vercel.
    verification: {
      ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : {}),
      ...(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } } : {}),
    },
    icons: { apple: "/apple-touch-icon.png" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b111c" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale } = await getServerTranslator();
  return (
    // suppressHydrationWarning: the theme init script adds the `dark` class before hydration.
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INTRO_GATE_SCRIPT }} />
        <link rel="sitemap" type="application/xml" title="Sitemap" href="/sitemap.xml" />
      </head>
      <body className="min-h-dvh font-sans">
        <AppProviders locale={locale} messages={locale === "en" ? null : getDictionary(locale)}>{children}</AppProviders>
      </body>
    </html>
  );
}
