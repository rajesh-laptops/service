"use client";

import type { MediaItemDoc } from "@lsc/shared-types";
import { ChevronLeftIcon, ChevronRightIcon, PlayIcon } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";

export const INSTAGRAM_PROFILE_URL = "https://www.instagram.com/rajesh_laptop_repairs/";

function InstagramGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.6" cy="6.4" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Official embed page for a post/reel permalink (Instagram's supported, no-token embed). */
export function instagramEmbedSrc(url: string): string | null {
  const m = /^https:\/\/(?:www\.)?instagram\.com\/(p|reel|tv)\/([A-Za-z0-9_-]+)/i.exec(url.trim());
  return m ? `https://www.instagram.com/${m[1]!.toLowerCase()}/${m[2]}/embed/` : null;
}

function coverUrl(bucket: string | null, path: string | null | undefined): string | null {
  if (!bucket || !path) return null;
  if (/^https:\/\//.test(path)) return path;
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(path)}?alt=media`;
}

/**
 * Reels the owner added in Admin → Media (type Instagram). Each tile is the owner's cover image
 * (9:16) when uploaded; otherwise Instagram's own embed of that reel, loaded lazily. Clicking opens
 * the original reel on Instagram. Nothing is shown when no reels are added (no placeholders).
 */
export function InstagramReelsStrip({ items, bucket }: { items: MediaItemDoc[]; bucket: string | null }) {
  const scroller = useRef<HTMLDivElement>(null);
  const reels = items.filter((i) => i.type === "instagram" && i.active && i.instagramUrl && instagramEmbedSrc(i.instagramUrl));
  if (!reels.length) return null;
  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * Math.max(220, el.clientWidth * 0.8), behavior: "smooth" });
  };
  return (
    <div className="relative" data-testid="instagram-reels">
      <div ref={scroller} className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pb-2 [scrollbar-width:none] sm:gap-4 [&::-webkit-scrollbar]:hidden" role="list">
        {reels.map((r) => {
          const cover = coverUrl(bucket, r.thumbnailPath);
          const embed = instagramEmbedSrc(r.instagramUrl!)!;
          return (
            <div key={r.id} role="listitem" className="w-[46vw] max-w-[220px] min-w-[150px] shrink-0 snap-start sm:w-[200px]">
              <div className="relative aspect-[9/16] overflow-hidden rounded-2xl border border-border bg-muted shadow-sm">
                {cover ? (
                  <a href={r.instagramUrl!} target="_blank" rel="noopener noreferrer" className="group block size-full" aria-label={`Watch “${r.title}” on Instagram`} data-testid="reel-tile">
                    {/* eslint-disable-next-line @next/next/no-img-element -- owner-uploaded cover from Firebase Storage, lazy-loaded */}
                    <img src={cover} alt={r.title} loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                    <span className="absolute top-1/2 left-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-slate-900 shadow">
                      <PlayIcon className="ml-0.5 size-5 fill-current" />
                    </span>
                    <InstagramGlyph className="absolute top-2.5 right-2.5 size-5 text-white drop-shadow" />
                  </a>
                ) : (
                  <iframe
                    src={embed}
                    title={r.title}
                    loading="lazy"
                    className="absolute inset-0 size-full border-0 bg-white"
                    allow="encrypted-media; picture-in-picture"
                    data-testid="reel-embed"
                  />
                )}
              </div>
              <a href={r.instagramUrl!} target="_blank" rel="noopener noreferrer" className="mt-2 line-clamp-1 block text-sm font-medium text-foreground hover:text-primary">
                {r.title}
              </a>
            </div>
          );
        })}
      </div>
      {reels.length > 2 ? (
        <>
          <Button type="button" size="icon" variant="outline" className="absolute top-[40%] -left-3 hidden rounded-full bg-background/95 shadow-md sm:inline-flex" onClick={() => scrollBy(-1)} aria-label="Previous reels"><ChevronLeftIcon /></Button>
          <Button type="button" size="icon" variant="outline" className="absolute top-[40%] -right-3 hidden rounded-full bg-background/95 shadow-md sm:inline-flex" onClick={() => scrollBy(1)} aria-label="Next reels"><ChevronRightIcon /></Button>
        </>
      ) : null}
    </div>
  );
}

export function FollowInstagramButton() {
  return (
    <Button asChild className="bg-[linear-gradient(45deg,#f09433,#e6683c,#dc2743,#cc2366,#bc1888)] text-white hover:opacity-95" data-testid="instagram-follow">
      <a href={INSTAGRAM_PROFILE_URL} target="_blank" rel="noopener noreferrer"><InstagramGlyph className="size-4" /> Follow on Instagram</a>
    </Button>
  );
}
