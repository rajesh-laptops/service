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
import { SITE_URL } from "@/features/public/seo";
import { getServerTranslator } from "@/lib/i18n/server";
import { THEME_INIT_SCRIPT } from "@/lib/theme/config";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return {
    title: { default: t("app.name"), template: `%s · ${t("app.name")}` },
    description: t("app.description"),
    applicationName: t("app.name"),
    appleWebApp: { capable: true, title: t("app.shortName"), statusBarStyle: "default" },
    formatDetection: { telephone: false },
    metadataBase: new URL(SITE_URL),
    keywords: ["laptop repair", "laptop service center", "Dell laptop repair", "HP laptop repair", "Lenovo laptop repair", "ASUS laptop repair", "Acer laptop repair", "MSI laptop repair", "MacBook repair", "refurbished laptops", "laptop screen replacement", "laptop battery replacement", "chip level repair"],
    openGraph: { type: "website", siteName: t("app.name"), title: t("app.name"), description: t("app.description"), locale: "en_IN" },
    robots: { index: true, follow: true },
    icons: { apple: "/apple-touch-icon.png" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1220" },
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
