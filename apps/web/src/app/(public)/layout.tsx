import type { ReactNode } from "react";
import { FloatingWhatsApp } from "@/features/public/business";
import { ScrollReveal } from "@/features/public/scroll-reveal";
import { LocalBusinessJsonLd, WebSiteJsonLd } from "@/features/public/seo";
import { SiteFooter, SiteHeader } from "@/features/public/site-chrome";
import { loadPublicProfile } from "@/lib/public/profile";

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const profile = await loadPublicProfile();
  const p = profile?.configured ? profile : null;
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <LocalBusinessJsonLd profile={profile} />
      <WebSiteJsonLd />
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <ScrollReveal />
      <SiteFooter profile={profile} />
      <FloatingWhatsApp number={p?.whatsappNumber ?? p?.phone ?? null} />
    </div>
  );
}
