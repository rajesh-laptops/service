import { getPublicDigitalProfile, isAdminConfigured } from "@lsc/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { DigitalProfileCard } from "@/features/profile/digital-profile-card";
import { profileUrl } from "@/features/profile/profile-url";
import { getServerTranslator } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

const load = cache(async (raw: string) => {
  if (!isAdminConfigured()) return null;
  return getPublicDigitalProfile(decodeURIComponent(raw)).catch(() => null);
});

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const p = await load(username);
  if (!p) return { title: "Profile not found", robots: { index: false, follow: false } };
  const description = [p.designation, p.company].filter(Boolean).join(" · ") || "Rajesh Laptop Repairs, Karimnagar";
  return {
    title: p.displayName,
    description,
    alternates: { canonical: `/${p.username}` },
    openGraph: { title: p.displayName, description, url: profileUrl(p.username), type: "profile", images: p.coverUrl || p.photoUrl ? [{ url: (p.coverUrl || p.photoUrl)! }] : undefined },
  };
}

/** Public digital business card: https://laptoprefix.in/<username>. Only fields the owner chose to show are stored publicly. */
export default async function DigitalProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const p = await load(username);
  if (!p) notFound();
  const { t } = await getServerTranslator();
  const labels = {
    call: t("dprofile.call"),
    whatsapp: t("dprofile.whatsapp"),
    email: t("dprofile.email"),
    website: t("dprofile.website"),
    save: t("dprofile.saveContact"),
    share: t("dprofile.share"),
    copy: t("dprofile.copy"),
    copied: t("dprofile.copied"),
    qr: t("dprofile.qr"),
    downloadQr: t("dprofile.downloadQr"),
  };
  return (
    <div className="bg-[radial-gradient(80%_60%_at_50%_0%,rgb(29_78_216/0.10),transparent)] px-4 py-10 sm:py-16">
      <DigitalProfileCard
        p={{ username: p.username, displayName: p.displayName, designation: p.designation, company: p.company, about: p.about, photoUrl: p.photoUrl, coverUrl: p.coverUrl, phone: p.phone, whatsapp: p.whatsapp, email: p.email, website: p.website }}
        labels={labels}
      />
    </div>
  );
}
