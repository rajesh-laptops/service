import { MegaphoneIcon } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHero, Section } from "@/features/public/section";
import { loadPublicPosts } from "@/lib/public/content";
import { refurbishedImageUrl } from "@/lib/public/image-url";
import { formatDate } from "@/lib/utils/format";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";
import { clientEnv } from "@/lib/env/client-env";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Updates & Offers — Rajesh Laptop Repairs, Karimnagar",
  description: "Latest repair updates, offers, refurbished laptop promotions and workshop announcements from Rajesh Laptop Repairs, Karimnagar.",
  alternates: { canonical: "/updates" },
};

const CATEGORY: Record<string, string> = { repair_update: "Repair update", offer: "Offer", refurbished: "Refurbished laptops", announcement: "Announcement" };

/** Posts approved by a manager appear here automatically (scheduled posts from their time). */
export default async function UpdatesPage() {
  const [posts] = await Promise.all([loadPublicPosts()]);
  const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  return (
    <>
      <PageHero eyebrow="From the workshop" title="Updates & offers" description="Repair updates, offers, refurbished laptop deals and news from our Karimnagar workshop." />
      <Section>
        {posts.length === 0 ? (
          <EmptyState icon={MegaphoneIcon} title="No updates yet" description="Check back soon for offers and workshop news." />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="public-posts">
            {posts.map((p) => {
              const img = p.images[0] ? refurbishedImageUrl(bucket, p.images[0]) : null;
              return (
                <article key={p.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Firebase Storage image, lazy-loaded
                    <img src={img} alt={p.title} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
                  ) : null}
                  <div className="space-y-2 p-4">
                    <p className="text-xs font-semibold tracking-wide text-primary uppercase">{CATEGORY[p.category] ?? p.category}</p>
                    <h2 className="text-lg font-semibold">{p.title}</h2>
                    <p className="text-sm whitespace-pre-line text-muted-foreground">{p.caption}</p>
                    <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
                      <time dateTime={new Date(p.publishedAtMs).toISOString()}>{formatDate(new Date(p.publishedAtMs))}</time>
                      {p.link ? <a href={p.link} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">Learn more →</a> : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Section>
    </>
  );
}
