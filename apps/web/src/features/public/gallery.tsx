"use client";

import type { MediaItemDoc } from "@lsc/shared-types";
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, ImageIcon, PlayCircleIcon, VideoIcon, ZoomInIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

function publicStorageUrl(bucket: string | null, storagePath: string | null | undefined): string | null {
  if (!bucket || !storagePath) return null;
  if (/^https?:\/\//.test(storagePath)) return storagePath;
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(storagePath)}?alt=media`;
}

function instagramEmbedUrl(rawUrl: string): string | null {
  const m = /^https:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i.exec(rawUrl.trim());
  if (!m) return null;
  const kind = m[1]!.toLowerCase() === "reels" ? "reel" : m[1]!.toLowerCase();
  return `https://www.instagram.com/${kind}/${m[2]}/embed/captioned/`;
}

function InstagramEmbedCard({ item }: { item: MediaItemDoc }) {
  const { t } = useI18n();
  const [embedBlocked, setEmbedBlocked] = useState(false);
  const embedSrc = item.instagramUrl ? instagramEmbedUrl(item.instagramUrl) : null;

  return (
    <article className="card-interactive flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card">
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
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  const filtered = filter === "all" ? items : items.filter((i) => i.type === filter);
  const photos = filtered
    .filter((i) => i.type === "photo")
    .map((item) => ({ item, url: publicStorageUrl(bucket, item.storagePath) }))
    .filter((x): x is { item: MediaItemDoc; url: string } => !!x.url);

  const lightboxIndex = lightboxId ? photos.findIndex((p) => p.item.id === lightboxId) : -1;
  const activePhoto = lightboxIndex >= 0 ? photos[lightboxIndex] : null;

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/60 p-10 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-xl border border-border bg-muted/70 text-primary">
          <ImageIcon className="size-5" />
        </div>
        <h3 className="mt-3 text-base font-semibold text-foreground">{t("gallery.emptyTitle")}</h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">{t("gallery.emptyBody")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("site.nav.gallery")}>
        {(["all", "instagram", "photo", "video"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={filter === tab}
            onClick={() => setFilter(tab)}
            className={cn(
              "rounded-lg border px-3.5 py-1.5 text-sm font-medium transition-[color,background-color,border-color,box-shadow] duration-150",
              filter === tab
                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                : "border-border bg-card text-muted-foreground hover:border-input hover:text-foreground",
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
        <div className="animate-tab-enter grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            if (item.type === "instagram") return <InstagramEmbedCard key={item.id} item={item} />;
            const mediaUrl = publicStorageUrl(bucket, item.storagePath);
            return (
              <article key={item.id} className="card-interactive group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card">
                <div className="relative aspect-[4/3] overflow-hidden bg-muted/40">
                  {item.type === "video" && mediaUrl ? (
                    <video
                      src={mediaUrl}
                      controls
                      preload="metadata"
                      playsInline
                      className="size-full object-cover"
                    />
                  ) : mediaUrl ? (
                    <button
                      type="button"
                      onClick={() => setLightboxId(item.id)}
                      aria-label={item.title}
                      className="group/btn relative block size-full overflow-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={mediaUrl}
                        alt={item.altText || item.title}
                        loading="lazy"
                        className="size-full object-cover transition-transform duration-300 group-hover/btn:scale-[1.03]"
                      />
                      <span className="pointer-events-none absolute right-3 bottom-3 flex size-8 items-center justify-center rounded-full bg-navy/75 text-white opacity-0 shadow-sm backdrop-blur-xs transition-opacity duration-150 group-hover/btn:opacity-100">
                        <ZoomInIcon className="size-4" aria-hidden="true" />
                      </span>
                    </button>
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

      <Dialog open={!!activePhoto} onOpenChange={(o) => !o && setLightboxId(null)}>
        <DialogContent className="max-w-4xl p-4 sm:p-6" closeLabel={t("common.close")}>
          {activePhoto ? (
            <>
              <DialogHeader>
                <DialogTitle>{activePhoto.item.title}</DialogTitle>
                <DialogDescription className={activePhoto.item.caption ? undefined : "sr-only"}>
                  {activePhoto.item.caption || activePhoto.item.title}
                </DialogDescription>
              </DialogHeader>
              <div className="relative overflow-hidden rounded-xl border border-border bg-muted/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activePhoto.url}
                  alt={activePhoto.item.altText || activePhoto.item.title}
                  className="max-h-[70dvh] w-full object-contain"
                />
                {photos.length > 1 ? (
                  <div className="pointer-events-none absolute inset-x-3 top-1/2 flex -translate-y-1/2 justify-between">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t("common.previous")}
                      className="pointer-events-auto rounded-full bg-card/90 shadow-md backdrop-blur-xs"
                      onClick={() => {
                        const prev = photos[(lightboxIndex - 1 + photos.length) % photos.length];
                        if (prev) setLightboxId(prev.item.id);
                      }}
                    >
                      <ChevronLeftIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t("common.next")}
                      className="pointer-events-auto rounded-full bg-card/90 shadow-md backdrop-blur-xs"
                      onClick={() => {
                        const next = photos[(lightboxIndex + 1) % photos.length];
                        if (next) setLightboxId(next.item.id);
                      }}
                    >
                      <ChevronRightIcon className="size-4" />
                    </Button>
                  </div>
                ) : null}
              </div>
              {photos.length > 1 ? (
                <p className="text-center text-xs text-muted-foreground tabular-nums">
                  {lightboxIndex + 1} / {photos.length}
                </p>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
