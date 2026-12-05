import { CalendarCheck2Icon, YoutubeIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { resolveBusinessInfo } from "@/config/business";
import { MediaGalleryGrid } from "@/features/public/gallery";
import { PageHero, Section } from "@/features/public/section";
import { clientEnv } from "@/lib/env/client-env";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicMedia } from "@/lib/public/content";
import { loadPublicProfile } from "@/lib/public/profile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/gallery" },
  title: "Laptop Repair Work Gallery — Karimnagar",
  description:
    "Explore authorized workshop photos, chip-level repair showcases, and official Instagram updates from Rajesh Laptop Repairs, Karimnagar.",
};

export default async function GalleryPage() {
  const [{ t }, profile, items] = await Promise.all([
    getServerTranslator(),
    loadPublicProfile(),
    loadPublicMedia(),
  ]);
  const info = resolveBusinessInfo(profile);
  const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? null;

  return (
    <>
      <PageHero
        eyebrow={t("gallery.eyebrow")}
        title={t("gallery.title")}
        description={t("gallery.description")}
      >
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild variant="accent" size="lg">
            <Link href="/slot">
              <CalendarCheck2Icon className="size-4" /> {t("site.bookSlot")}
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href={info.youtubeUrl} target="_blank" rel="noreferrer">
              <YoutubeIcon className="size-4 text-destructive" /> {t("gallery.visitYoutube")}
            </a>
          </Button>
        </div>
      </PageHero>

      <Section>
        <MediaGalleryGrid items={items} bucket={bucket} />
      </Section>
    </>
  );
}
