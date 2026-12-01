"use client";

import type { MediaItemDoc } from "@lsc/shared-types";
import { ExternalLinkIcon, ImageIcon, PlayCircleIcon, VideoIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

function publicStorageUrl(bucket: string | null, storagePath: string | null | undefined): string | null {
  if (!bucket || !storagePath) return null;
  if (/^https?:\/\//.test(storagePath)) return storagePath;
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(storagePath)}?alt=media`;
}

function instagramEmbedUrl(rawUrl: string): string | null {
  const m = /^https:\/\/(?:www\.)?instagram\.com\/(p|reel|tv)\/([A-Za-z0-9_-]+)/i.exec(rawUrl.trim());
  if (!m) return null;
  return `https://www.instagram.com/${m[1]!.toLowerCase()}/${m[2]}/embed/captioned/`;
}

function InstagramEmbedCard({ item }: { item: MediaItemDoc }) {
  const { t } = useI18n();
  const [embedBlocked, setEmbedBlocked] = useState(false);
  const embedSrc = item.instagramUrl ? instagramEmbedUrl(item.instagramUrl) : null;

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
      <div className="relative bg-muted/40">
        {embedSrc && !embedBlocked ? (
          <iframe
            src={embedSrc}
            title={item.title}
            loading="lazy"
            className="h-[460px] w-full border-0 bg-background"
            allow="encrypted-media"
            referrerPolicy="strict-origin-when-cross-origin"
            onError={() => setEmbedBlocked(true)}
          />
        ) : (
          <div className="flex h-64 flex-col items-center justify-center gap-3 p-6 text-center">
            <PlayCircleIcon className="size-10 text-primary/70" />
            <p className="text-sm font-medium text-foreground">{item.title}</p>
            <p className="max-w-xs text-xs text-muted-foreground">{t("gallery.instagramFallback")}</p>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div>
          <h3 className="font-semibold text-foreground">{item.title}</h3>
          {item.caption ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.caption}</p> : null}
        </div>
        {item.instagramUrl ? (
          <Button asChild variant="outline" size="sm" className="w-fit">
            <a href={item.instagramUrl} target="_blank" rel="noreferrer">
              {t("gallery.openInstagram")} <ExternalLinkIcon className="size-3.5" />
            </a>
          </Button>
        ) : null}
      </div>
    </article>
  );
}

export function MediaGalleryGrid({ items, bucket }: { items: MediaItemDoc[]; bucket: string | null }) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<"all" | "instagram" | "photo" | "video">("all");

  const filtered = filter === "all" ? items : items.filter((i) => i.type === filter);

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/60 p-10 text-center">
        <ImageIcon className="mx-auto size-10 text-muted-foreground/60" />
        <h3 className="mt-3 text-base font-semibold text-foreground">{t("gallery.emptyTitle")}</h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">{t("gallery.emptyBody")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(["all", "instagram", "photo", "video"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={cn(
              "rounded-lg border px-3.5 py-1.5 text-sm font-medium transition-colors",
              filter === tab
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`gallery.filters.${tab}` as never)}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          {t("gallery.noMatch")}
        </p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            if (item.type === "instagram") return <InstagramEmbedCard key={item.id} item={item} />;
            const mediaUrl = publicStorageUrl(bucket, item.storagePath);
            return (
              <article key={item.id} className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
                <div className="relative aspect-[4/3] bg-muted/40">
                  {item.type === "video" && mediaUrl ? (
                    <video
                      src={mediaUrl}
                      controls
                      preload="metadata"
                      playsInline
                      className="size-full object-cover"
                    />
                  ) : mediaUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mediaUrl}
                      alt={item.title}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground">
                      {item.type === "video" ? <VideoIcon className="size-8" /> : <ImageIcon className="size-8" />}
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <h3 className="font-semibold text-foreground">{item.title}</h3>
                  {item.caption ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.caption}</p> : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
