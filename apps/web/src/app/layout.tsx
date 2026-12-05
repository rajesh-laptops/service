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
import { BUSINESS_DEFAULTS } from "@/config/business";
import { SITE_URL } from "@/features/public/seo";
import { getServerTranslator } from "@/lib/i18n/server";
import { THEME_INIT_SCRIPT } from "@/lib/theme/config";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  const title = "Rajesh Laptop Repairs — Expert Laptop Repair & Chip-Level Service in Karimnagar";
  const description =
    "Expert laptop repair and chip-level motherboard service in Karimnagar, Telangana. Dell, HP, Lenovo, ASUS, Acer, MSI & MacBook repairs, screens, batteries, SSD/RAM upgrades, and refurbished laptops.";
  return {
    title: { default: title, template: `%s · ${t("app.name")}` },
    description,
    applicationName: t("app.name"),
    appleWebApp: { capable: true, title: t("app.shortName"), statusBarStyle: "default" },
    formatDetection: { telephone: false },
    metadataBase: new URL(SITE_URL),
    alternates: { canonical: "/" },
    keywords: [
      "laptop repair Karimnagar",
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
    ],
    openGraph: {
      type: "website",
      siteName: t("app.name"),
      title,
      description,
      url: SITE_URL,
      locale: "en_IN",
      images: [{ url: "/images/hero-chip-level-lab.jpg", width: 1408, height: 768, alt: "Rajesh Laptop Repairs Karimnagar — Chip-Level Laptop Service" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/images/hero-chip-level-lab.jpg"],
    },
    other: {
      "geo.region": "IN-TG",
      "geo.placename": "Karimnagar, Telangana",
      "geo.position": `${BUSINESS_DEFAULTS.coordinates.latitude};${BUSINESS_DEFAULTS.coordinates.longitude}`,
      ICBM: BUSINESS_DEFAULTS.coordinatesLabel,
    },
    robots: { index: true, follow: true },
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
      </head>
      <body className="min-h-dvh font-sans">
        <AppProviders locale={locale}>{children}</AppProviders>
      </body>
    </html>
  );
}
