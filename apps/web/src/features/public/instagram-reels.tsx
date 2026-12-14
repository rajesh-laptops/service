"use client";

import type { MediaItemDoc } from "@lsc/shared-types";
import {
  ArrowUpRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  PauseIcon,
  PlayIcon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const INSTAGRAM_PROFILE_URL = "https://www.instagram.com/rajesh_laptop_repairs/";
export const INSTAGRAM_HANDLE = "@rajesh_laptop_repairs";

export function InstagramGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export interface ParsedInstagramUrl {
  kind: "reel" | "post";
  segment: "p" | "reel" | "tv";
  shortcode: string;
  embedSrc: string;
}

const INSTAGRAM_PERMALINK_RE =
  /^https:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;

/** Parses official Instagram Reel (/reel/, /reels/, /tv/) and Post (/p/) permalinks. */
export function parseInstagramUrl(url: string | null | undefined): ParsedInstagramUrl | null {
  if (!url) return null;
  const m = INSTAGRAM_PERMALINK_RE.exec(url.trim());
  if (!m) return null;
  const rawSeg = m[1]!.toLowerCase();
  const segment: "p" | "reel" | "tv" = rawSeg === "reels" ? "reel" : (rawSeg as "p" | "reel" | "tv");
  const shortcode = m[2]!;
  return {
    kind: segment === "p" ? "post" : "reel",
    segment,
    shortcode,
    embedSrc: `https://www.instagram.com/${segment}/${shortcode}/embed/`,
  };
}

/** Official embed page for a post/reel permalink (Instagram's supported, no-token embed). */
export function instagramEmbedSrc(url: string): string | null {
  return parseInstagramUrl(url)?.embedSrc ?? null;
}

function storageMediaUrl(bucket: string | null, path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https:\/\//.test(path)) return path;
  if (!bucket) return null;
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(path)}?alt=media`;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

function ReelPlayBadge({
  active = false,
  playing = false,
  showWatchLabel = false,
  compact = false,
}: {
  active?: boolean;
  playing?: boolean;
  showWatchLabel?: boolean;
  compact?: boolean;
}) {
  const badgeSize = compact ? "size-12" : "size-14";
  const iconSize = compact ? "size-5" : "size-6";

  return (
    <span
      aria-hidden="true"
      data-testid="reel-play-badge"
      data-state={playing ? "playing" : active ? "active" : "idle"}
      className={cn(
        "pointer-events-none flex flex-col items-center gap-2 transition-[opacity,transform] duration-200 ease-out motion-reduce:transform-none",
        !compact && "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2",
        playing ? "scale-75 opacity-0" : "scale-100 opacity-100",
      )}
    >
      <span
        className={cn(
          "relative flex items-center justify-center rounded-full transition-transform duration-200 ease-out group-hover:scale-110 group-focus-visible:scale-110 motion-reduce:transform-none",
          badgeSize,
        )}
      >
        <span
          className={cn(
            "animate-reel-play-ring absolute inset-0 rounded-full border-2 border-white/65 bg-white/20 motion-reduce:animate-none",
            playing && "[animation-play-state:paused]",
          )}
        />
        <span
          className={cn(
            "animate-reel-play-ring-delayed absolute inset-0 rounded-full border border-white/45 motion-reduce:animate-none",
            playing && "[animation-play-state:paused]",
          )}
        />
        <span
          className={cn(
            "animate-reel-play-breathe relative flex size-full items-center justify-center rounded-full bg-white/92 text-navy shadow-[0_12px_30px_-6px_rgb(9_14_24/0.55)] ring-1 ring-white/80 backdrop-blur-md transition-colors duration-200 ease-out group-hover:bg-white group-hover:[animation-play-state:paused] motion-reduce:animate-none",
            active && "bg-white",
          )}
        >
          <PlayIcon
            className={cn(
              "ml-0.5 fill-current transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-hover:scale-105 motion-reduce:transform-none",
              iconSize,
            )}
          />
        </span>
      </span>

      {showWatchLabel ? (
        <span className="translate-y-1 text-[11px] font-semibold tracking-wide text-white/95 opacity-0 drop-shadow-[0_1px_4px_rgb(9_14_24/0.8)] transition-[opacity,transform] duration-200 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 motion-reduce:transform-none">
          Watch Reel
        </span>
      ) : null}
    </span>
  );
}

interface CarouselEntry {
  item: MediaItemDoc;
  parsed: ParsedInstagramUrl;
  cover: string | null;
  previewVideo: string | null;
}

function isUnmodifiedPrimaryClick(e: React.MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

function ReelLightboxStage({ entry }: { entry: CarouselEntry }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const [embedFailed, setEmbedFailed] = useState(false);
  const [embedLoaded, setEmbedLoaded] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  const hasVideo = Boolean(entry.previewVideo && !videoFailed);
  const hasCover = Boolean(entry.cover && !coverFailed);

  useEffect(() => {
    const frame = iframeRef.current;
    if (!frame || hasVideo || embedFailed) return;
    const onErr = () => setEmbedFailed(true);
    frame.addEventListener("error", onErr);
    return () => frame.removeEventListener("error", onErr);
  }, [hasVideo, embedFailed]);

  if (hasVideo) {
    return (
      <video
        src={entry.previewVideo!}
        poster={hasCover ? entry.cover! : undefined}
        controls
        autoPlay
        loop
        playsInline
        preload="auto"
        data-testid="reel-lightbox-video"
        onError={() => setVideoFailed(true)}
        className="size-full bg-black object-contain"
      />
    );
  }

  if (!embedFailed) {
    return (
      <div className="relative size-full bg-navy">
        {!embedLoaded ? (
          <div
            aria-hidden="true"
            className="skeleton-shimmer absolute inset-0 flex items-center justify-center bg-navy text-white"
          >
            <ReelPlayBadge compact />
          </div>
        ) : null}
        <iframe
          ref={iframeRef}
          src={entry.parsed.embedSrc}
          title={entry.item.title}
          referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          onLoad={() => setEmbedLoaded(true)}
          onError={() => setEmbedFailed(true)}
          data-testid="reel-lightbox-embed"
          className="absolute inset-0 size-full border-0 bg-white"
        />
      </div>
    );
  }

  return (
    <div
      data-testid="reel-lightbox-fallback"
      className="relative flex size-full flex-col items-center justify-center overflow-hidden bg-[linear-gradient(155deg,#102447_0%,#183b70_58%,#0875e1_100%)] p-6 text-center text-white"
    >
      {hasCover ? (
        // eslint-disable-next-line @next/next/no-img-element -- fallback preview thumbnail inside lightbox
        <img
          src={entry.cover!}
          alt={entry.item.title}
          referrerPolicy="no-referrer"
          onError={() => setCoverFailed(true)}
          className="absolute inset-0 size-full object-cover opacity-35"
        />
      ) : null}
      <div className="relative z-10 flex flex-col items-center gap-3">
        <ReelPlayBadge compact />
        <p className="max-w-xs text-sm font-semibold text-white">{entry.item.title}</p>
        <p className="max-w-xs text-xs leading-relaxed text-white/80">
          In-page playback is unavailable for this Reel. Watch it directly on Instagram.
        </p>
        <Button asChild size="sm" variant="secondary" className="mt-1">
          <a href={entry.item.instagramUrl!} target="_blank" rel="noopener noreferrer">
            Watch on Instagram <ExternalLinkIcon className="size-3.5" />
          </a>
        </Button>
      </div>
    </div>
  );
}

function ReelLightboxModal({
  reels,
  activeId,
  onClose,
  onSelect,
}: {
  reels: CarouselEntry[];
  activeId: string | null;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const activeIndex = activeId ? reels.findIndex((r) => r.item.id === activeId) : -1;
  const activeReel = activeIndex >= 0 ? reels[activeIndex]! : null;
  const canNavigate = reels.length > 1;

  const step = (dir: 1 | -1) => {
    if (!canNavigate || activeIndex < 0) return;
    const next = reels[(activeIndex + dir + reels.length) % reels.length];
    if (next) onSelect(next.item.id);
  };

  return (
    <Dialog open={Boolean(activeReel)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel="Close Reel viewer"
        data-testid="reel-lightbox"
        onKeyDown={(e) => {
          if (!canNavigate) return;
          const target = e.target as HTMLElement | null;
          if (target?.tagName === "VIDEO" || target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") {
            return;
          }
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            e.stopPropagation();
            step(-1);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            e.stopPropagation();
            step(1);
          }
        }}
        className="w-[calc(100%-1.5rem)] max-w-md gap-0 overflow-hidden rounded-2xl border-border bg-card p-0 md:max-w-[820px]"
      >
        {activeReel ? (
          <div className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto md:grid md:grid-cols-[340px_minmax(0,1fr)] md:overflow-hidden lg:grid-cols-[372px_minmax(0,1fr)]">
            {/* Compact top bar on mobile so the close button always sits on a high-contrast surface */}
            <div className="flex items-center gap-2.5 border-b border-border bg-card px-4 py-3 pr-12 md:hidden">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[linear-gradient(135deg,#f09433_0%,#dc2743_55%,#bc1888_100%)] text-white">
                <InstagramGlyph className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-navy dark:text-foreground">
                  {INSTAGRAM_HANDLE}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  <span>Reel</span>
                  {canNavigate ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">
                        {activeIndex + 1} / {reels.length}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            {/* 9:16 Vertical Video Stage */}
            <div className="relative mx-auto flex aspect-[9/16] max-h-[58dvh] w-full items-center justify-center bg-navy md:mx-0 md:max-h-[82dvh] md:min-h-[540px]">
              <ReelLightboxStage key={activeReel.item.id} entry={activeReel} />
            </div>

            {/* Full Caption, Metadata & Actions Panel */}
            <div className="flex flex-col justify-between gap-5 bg-card p-5 md:max-h-[82dvh] md:overflow-y-auto md:p-6">
              <div className="space-y-4">
                <div className="hidden items-center gap-3 border-b border-border/80 pb-4 pr-8 md:flex">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#f09433_0%,#dc2743_55%,#bc1888_100%)] text-white shadow-xs">
                    <InstagramGlyph className="size-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-navy dark:text-foreground">
                      {INSTAGRAM_HANDLE}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span>Instagram Reel</span>
                      {canNavigate ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums" data-testid="reel-lightbox-counter">
                            {activeIndex + 1} / {reels.length}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                </div>

                <DialogHeader className="pr-0 md:pr-2">
                  <DialogTitle
                    data-testid="reel-lightbox-title"
                    className="text-base leading-snug font-semibold text-navy sm:text-lg dark:text-foreground"
                  >
                    {activeReel.item.title}
                  </DialogTitle>
                  <DialogDescription
                    data-testid="reel-lightbox-caption"
                    className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-muted-foreground"
                  >
                    {activeReel.item.caption ||
                      "Watch this workshop highlight from Rajesh Laptop Repairs in Karimnagar."}
                  </DialogDescription>
                </DialogHeader>
              </div>

              <div className="space-y-3 border-t border-border/80 pt-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    asChild
                    size="default"
                    className="press-effect h-10 flex-1 rounded-xl bg-[linear-gradient(135deg,#f09433_0%,#e6683c_25%,#dc2743_55%,#cc2366_80%,#bc1888_100%)] px-4 font-semibold text-white hover:opacity-95 hover:text-white whitespace-nowrap"
                    data-testid="reel-lightbox-open-instagram"
                  >
                    <a
                      href={activeReel.item.instagramUrl!}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <InstagramGlyph className="size-4 shrink-0" />
                      <span>Open on Instagram</span>
                      <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </Button>
                </div>

                {canNavigate ? (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => step(-1)}
                      data-testid="reel-lightbox-prev"
                      className="h-10 min-w-[104px] rounded-xl whitespace-nowrap"
                    >
                      <ChevronLeftIcon className="size-4" />
                      <span>Previous</span>
                    </Button>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums md:hidden">
                      {activeIndex + 1} / {reels.length}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => step(1)}
                      data-testid="reel-lightbox-next"
                      className="h-10 min-w-[104px] rounded-xl whitespace-nowrap"
                    >
                      <span>Next</span>
                      <ChevronRightIcon className="size-4" />
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function InstagramCard({
  item,
  parsed,
  cover,
  previewVideo,
  isActivePreview,
  docHidden,
  onRegisterCard,
  onHoverChange,
  onOpenLightbox,
}: {
  item: MediaItemDoc;
  parsed: ParsedInstagramUrl;
  cover: string | null;
  previewVideo: string | null;
  isActivePreview: boolean;
  docHidden: boolean;
  onRegisterCard: (id: string, el: HTMLElement | null) => void;
  onHoverChange: (id: string, active: boolean) => void;
  onOpenLightbox: (id: string) => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [imgFailed, setImgFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [embedFailed, setEmbedFailed] = useState(false);
  const [embedLoaded, setEmbedLoaded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [muted, setMuted] = useState(true);

  const isReel = parsed.kind === "reel";
  const href = item.instagramUrl!;
  const hasWorkingCover = Boolean(cover && !imgFailed);
  const hasWorkingVideo = Boolean(isReel && previewVideo && !videoFailed);
  const hasRichTile = hasWorkingCover || hasWorkingVideo;
  const shouldPlayVideo = !docHidden && hasWorkingVideo && isActivePreview;

  const setCardElement = useCallback(
    (el: HTMLElement | null) => {
      if (isReel && hasWorkingVideo) {
        onRegisterCard(item.id, el);
      }
    },
    [isReel, hasWorkingVideo, item.id, onRegisterCard],
  );

  const handleReelOpen = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isReel || !isUnmodifiedPrimaryClick(e)) return;
    e.preventDefault();
    onOpenLightbox(item.id);
  };

  useEffect(() => {
    const frame = iframeRef.current;
    if (!frame || hasRichTile || embedFailed) return;
    const onErr = () => setEmbedFailed(true);
    frame.addEventListener("error", onErr);
    return () => frame.removeEventListener("error", onErr);
  }, [hasRichTile, embedFailed]);

  // Keep video muted state synchronized without restarting or seeking playback when toggling audio.
  useEffect(() => {
    const v = videoRef.current;
    if (v) v.muted = muted;
  }, [muted]);

  // Drive HTMLVideoElement playback on hover (desktop) or single-active centered scroll-in-view.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !hasWorkingVideo) return;
    if (shouldPlayVideo) {
      const p = v.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => setVideoPlaying(false));
      }
    } else {
      v.pause();
      if (v.readyState >= 1) {
        try {
          v.currentTime = 0;
        } catch {
          // Ignore seek errors on unbuffered streams
        }
      }
    }
  }, [shouldPlayVideo, hasWorkingVideo]);

  const isVideoActive = hasWorkingVideo && shouldPlayVideo && videoPlaying;
  const isPreviewEngaged = hovered || isActivePreview;
  const cardWidthClass = isReel
    ? "w-[191px] sm:w-[218px] lg:w-[232px]"
    : "w-[272px] max-w-[82vw] sm:w-[310px] lg:w-[330px]";
  const frameAspectClass = isReel ? "aspect-[9/16]" : "aspect-[4/5]";

  const enterPreview = () => {
    setHovered(true);
    onHoverChange(item.id, true);
  };

  const leavePreview = () => {
    setHovered(false);
    onHoverChange(item.id, false);
  };

  return (
    <article
      ref={setCardElement}
      role="listitem"
      data-kind={parsed.kind}
      data-reel-id={item.id}
      data-preview-active={isPreviewEngaged || isVideoActive ? "true" : "false"}
      data-testid="instagram-card"
      onMouseEnter={isReel ? enterPreview : undefined}
      onMouseLeave={isReel ? leavePreview : undefined}
      onFocus={isReel ? enterPreview : undefined}
      onBlur={
        isReel
          ? (e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) leavePreview();
            }
          : undefined
      }
      className={cn("group/card flex shrink-0 snap-start flex-col", cardWidthClass)}
    >
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-2xl border border-border/90 bg-card shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out",
          "hover:-translate-y-1 hover:border-primary/35 hover:shadow-card-hover motion-reduce:hover:translate-y-0",
          isVideoActive && "border-primary/40 shadow-card-hover",
          frameAspectClass,
        )}
      >
        {hasRichTile ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            onClick={handleReelOpen}
            className="group relative block size-full bg-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            aria-label={isReel ? `Play Reel “${item.title}”` : `Open post “${item.title}” on Instagram`}
            data-testid="reel-tile"
          >
            {hasWorkingCover ? (
              // eslint-disable-next-line @next/next/no-img-element -- owner-managed cover thumbnail, lazy-loaded
              <img
                src={cover!}
                alt={item.title}
                loading="lazy"
                decoding="async"
                draggable={false}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className={cn(
                  "block size-full object-cover transition-transform ease-out motion-reduce:transform-none",
                  isReel
                    ? "duration-700 group-hover:scale-[1.07] group-focus-visible:scale-[1.07]"
                    : "duration-500 group-hover:scale-[1.04]",
                  isReel && isPreviewEngaged && "scale-[1.07]",
                )}
              />
            ) : null}

            {hasWorkingVideo ? (
              <video
                ref={videoRef}
                src={previewVideo!}
                poster={hasWorkingCover ? cover! : undefined}
                muted={muted}
                loop
                playsInline
                preload="metadata"
                aria-hidden="true"
                data-testid="reel-preview-video"
                onPlaying={() => setVideoPlaying(true)}
                onPause={() => {
                  setVideoPlaying(false);
                  setVideoProgress(null);
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  if (v.duration && Number.isFinite(v.duration) && v.duration > 0) {
                    setVideoProgress(Math.min(1, Math.max(0, v.currentTime / v.duration)));
                  }
                }}
                onError={() => {
                  setVideoPlaying(false);
                  setVideoFailed(true);
                }}
                className={cn(
                  "absolute inset-0 block size-full object-cover transition-opacity duration-300 ease-out",
                  hasWorkingCover ? (isVideoActive ? "opacity-100" : "opacity-0") : "opacity-100",
                )}
              />
            ) : null}

            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/85 via-navy/20 to-navy/10 transition-opacity duration-200 group-hover:from-navy/90"
            />

            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-3 right-3 flex size-8 items-center justify-center rounded-full bg-navy/50 text-white backdrop-blur-sm"
            >
              <InstagramGlyph className="size-4" />
            </span>

            {hasWorkingVideo && (isVideoActive || isPreviewEngaged) ? (
              <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={muted ? "Unmute preview" : "Mute preview"}
                  data-testid="reel-mute-toggle"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setMuted((m) => !m);
                  }}
                  className="flex size-8 items-center justify-center rounded-full bg-navy/65 text-white backdrop-blur-sm transition-colors hover:bg-navy/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  {muted ? <VolumeXIcon className="size-4" /> : <Volume2Icon className="size-4" />}
                </button>
                {isVideoActive ? (
                  <span
                    aria-hidden="true"
                    data-testid="reel-live-preview-badge"
                    className="pointer-events-none inline-flex h-6 items-center gap-1 rounded-full bg-navy/65 px-2 text-[10px] font-semibold tracking-wide text-white backdrop-blur-sm"
                  >
                    <span className="inline-flex h-2.5 items-end gap-[2px]">
                      <span className="h-full w-[2px] origin-bottom rounded-full bg-white animate-[reel-eq-bar_0.9s_ease-in-out_infinite] motion-reduce:animate-none" />
                      <span className="h-full w-[2px] origin-bottom rounded-full bg-white animate-[reel-eq-bar_0.75s_ease-in-out_0.2s_infinite] motion-reduce:animate-none" />
                      <span className="h-full w-[2px] origin-bottom rounded-full bg-white animate-[reel-eq-bar_1.05s_ease-in-out_0.35s_infinite] motion-reduce:animate-none" />
                    </span>
                    <span>Preview</span>
                  </span>
                ) : null}
              </div>
            ) : null}

            {isReel ? (
              <ReelPlayBadge
                active={isPreviewEngaged}
                playing={isVideoActive}
                showWatchLabel={!hasWorkingVideo}
              />
            ) : null}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3.5 text-white">
              <p className="line-clamp-2 text-sm leading-snug font-semibold text-white">
                {item.title}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-white/80">
                <span>{isReel ? (isVideoActive ? "Playing preview" : "Reel") : "Post"}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5">
                  {isReel ? "Play Reel" : "Instagram"}
                  {!isReel ? (
                    <ArrowUpRightIcon className="size-3 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  ) : null}
                </span>
              </p>
            </div>

            {/* Real-time playback or hover preview progress hairline on 9:16 Reels */}
            {isReel ? (
              <span
                aria-hidden="true"
                data-testid="reel-hover-progress"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-white/20"
              >
                {isVideoActive && videoProgress !== null ? (
                  <span
                    className="block h-full w-full origin-left bg-white/95 transition-transform duration-150 ease-linear motion-reduce:transition-none"
                    style={{ transform: `scaleX(${videoProgress})` }}
                  />
                ) : (
                  <span
                    className={cn(
                      "block h-full w-full origin-left bg-white/90 transition-transform ease-linear motion-reduce:transition-none",
                      isPreviewEngaged || isVideoActive ? "scale-x-100 duration-[2600ms]" : "scale-x-0 duration-200",
                    )}
                  />
                )}
              </span>
            ) : null}
          </a>
        ) : !embedFailed && !imgFailed ? (
          <div className="group relative size-full bg-muted/50">
            {!embedLoaded ? (
              <div
                aria-hidden="true"
                className="skeleton-shimmer absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted/60 text-muted-foreground"
              >
                <InstagramGlyph className="size-6 opacity-50" />
              </div>
            ) : null}
            <iframe
              ref={iframeRef}
              src={parsed.embedSrc}
              title={item.title}
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 size-full border-0 bg-white"
              allow="encrypted-media; picture-in-picture"
              onLoad={() => setEmbedLoaded(true)}
              onError={() => setEmbedFailed(true)}
              data-testid="reel-embed"
            />
            {isReel ? (
              <button
                type="button"
                onClick={() => onOpenLightbox(item.id)}
                aria-label={`Play Reel “${item.title}” in player`}
                data-testid="reel-embed-trigger"
                className="absolute inset-0 z-10 flex cursor-pointer items-center justify-center bg-navy/10 transition-colors duration-200 hover:bg-navy/25 focus-visible:bg-navy/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <ReelPlayBadge active={isPreviewEngaged} showWatchLabel />
              </button>
            ) : null}
          </div>
        ) : (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            data-testid="instagram-fallback-tile"
            className="group flex size-full flex-col items-center justify-between bg-[linear-gradient(155deg,#102447_0%,#183b70_58%,#0875e1_100%)] p-5 text-center text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span className="self-end text-white/80">
              <InstagramGlyph className="size-5" />
            </span>
            <div className="flex flex-col items-center space-y-3">
              {isReel ? (
                <ReelPlayBadge active={isPreviewEngaged} compact />
              ) : (
                <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-white/12 text-white backdrop-blur-xs">
                  <InstagramGlyph className="size-5" />
                </span>
              )}
              <p className="line-clamp-3 text-sm leading-snug font-semibold text-white">{item.title}</p>
              <p className="text-xs leading-relaxed text-white/75">
                Preview unavailable · Open directly on Instagram
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-white/95">
              Open on Instagram <ExternalLinkIcon className="size-3.5" />
            </span>
          </a>
        )}
      </div>

      {/* Direct link below every card — Reels open in the in-page lightbox; posts open Instagram directly */}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        onClick={handleReelOpen}
        className="mt-2.5 flex w-full items-start justify-between gap-2 px-0.5 text-left transition-colors hover:text-primary"
      >
        <span className="min-w-0">
          <span className="line-clamp-1 block text-sm font-semibold text-navy transition-colors group-hover/card:text-primary dark:text-foreground">
            {item.title}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="shrink-0">{isReel ? "Reel" : "Post"}</span>
            {item.caption ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{item.caption}</span>
              </>
            ) : (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{INSTAGRAM_HANDLE}</span>
              </>
            )}
          </span>
        </span>
        <ArrowUpRightIcon
          className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5 group-hover/card:text-primary"
          aria-hidden="true"
        />
      </a>
    </article>
  );
}

const AUTO_SCROLL_INTERVAL_MS = 3500;
const AUTO_SCROLL_MANUAL_COOLDOWN_MS = 4500;

/**
 * Horizontally scrollable carousel of owner-curated Instagram Reels (9:16) and Posts (4:5)
 * from Admin → Media (type "instagram"). Supports single-active muted video hover & centered
 * auto-play previews, smooth automatic horizontal scrolling (pausing on hover, touch, focus,
 * or when playing a Reel in the lightbox), touch/swipe, desktop drag-to-scroll, prev/next
 * arrows, keyboard arrows, and click-to-play in-website Reel lightbox playback.
 * Returns null when empty (zero fake posts).
 */
export function InstagramReelsStrip({ items, bucket }: { items: MediaItemDoc[]; bucket: string | null }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const cardElementsRef = useRef<Map<string, HTMLElement>>(new Map());
  const ratiosRef = useRef<Map<string, number>>(new Map());
  const dragRef = useRef({ active: false, startX: 0, startScroll: 0, moved: false });
  const manualCooldownRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [lightboxReelId, setLightboxReelId] = useState<string | null>(null);
  const [hoveredReelId, setHoveredReelId] = useState<string | null>(null);
  const [centeredReelId, setCenteredReelId] = useState<string | null>(null);
  const [carouselVisible, setCarouselVisible] = useState(true);
  const [docHidden, setDocHidden] = useState(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const [interactionPaused, setInteractionPaused] = useState(false);

  const entries: CarouselEntry[] = items
    .filter((i) => i.type === "instagram" && i.active && i.instagramUrl)
    .map((item) => {
      const parsed = parseInstagramUrl(item.instagramUrl);
      if (!parsed) return null;
      return {
        item,
        parsed,
        cover: storageMediaUrl(bucket, item.thumbnailPath),
        previewVideo: parsed.kind === "reel" ? storageMediaUrl(bucket, item.storagePath) : null,
      };
    })
    .filter((x): x is CarouselEntry => x !== null);

  const reelEntries = entries.filter((e) => e.parsed.kind === "reel");
  const videoReelCount = reelEntries.filter((e) => Boolean(e.previewVideo)).length;
  const isAutoScrollActive =
    entries.length > 1 &&
    !autoScrollPaused &&
    !interactionPaused &&
    !dragging &&
    !lightboxReelId;

  // Coordinate a single active 9:16 Reel preview at a time (hover/focus wins; otherwise the single centered Reel).
  const activePreviewId =
    lightboxReelId || dragging || docHidden
      ? null
      : (hoveredReelId ?? (!prefersReducedMotion() && carouselVisible ? centeredReelId : null));

  const onRegisterCard = useCallback((id: string, el: HTMLElement | null) => {
    if (el) cardElementsRef.current.set(id, el);
    else {
      cardElementsRef.current.delete(id);
      ratiosRef.current.delete(id);
    }
  }, []);

  const onHoverChange = useCallback((id: string, active: boolean) => {
    setHoveredReelId((cur) => (active ? id : cur === id ? null : cur));
  }, []);

  // Pause video previews automatically when browser tab goes hidden.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVis = () => setDocHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Pause centered auto-play when the carousel itself scrolls off-screen vertically.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (obsEntries) => {
        setCarouselVisible(obsEntries.some((e) => e.isIntersecting));
      },
      { threshold: 0.2 },
    );
    io.observe(scroller);
    return () => io.disconnect();
  }, [entries.length]);

  // Pick ONLY the single most-centered visible 9:16 Reel for muted auto-play (never 3–4 at once).
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || videoReelCount === 0 || typeof IntersectionObserver === "undefined") return;
    const pickBest = () => {
      const scrollerRect = scroller.getBoundingClientRect();
      const scrollerCenter = scrollerRect.left + scrollerRect.width / 2;
      let bestId: string | null = null;
      let bestScore = -1;
      for (const [id, ratio] of ratiosRef.current.entries()) {
        if (ratio < 0.65) continue;
        const el = cardElementsRef.current.get(id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const cardCenter = rect.left + rect.width / 2;
        const distPenalty = Math.min(0.35, Math.abs(cardCenter - scrollerCenter) / Math.max(1, scrollerRect.width));
        const score = ratio - distPenalty;
        if (score > bestScore) {
          bestScore = score;
          bestId = id;
        }
      }
      setCenteredReelId(bestId);
    };

    const io = new IntersectionObserver(
      (obsEntries) => {
        for (const entry of obsEntries) {
          const id = (entry.target as HTMLElement).dataset.reelId;
          if (!id) continue;
          ratiosRef.current.set(id, entry.isIntersecting ? entry.intersectionRatio : 0);
        }
        pickBest();
      },
      { root: scroller, threshold: [0, 0.35, 0.65, 0.85, 1] },
    );

    for (const el of cardElementsRef.current.values()) {
      io.observe(el);
    }
    scroller.addEventListener("scroll", pickBest, { passive: true });
    return () => {
      io.disconnect();
      scroller.removeEventListener("scroll", pickBest);
    };
  }, [videoReelCount, entries.length]);

  const syncScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanPrev(el.scrollLeft > 8);
    setCanNext(maxScroll > 8 && el.scrollLeft < maxScroll - 8);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    syncScrollState();
    el.addEventListener("scroll", syncScrollState, { passive: true });
    window.addEventListener("resize", syncScrollState, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(syncScrollState);
      ro.observe(el);
    }
    return () => {
      el.removeEventListener("scroll", syncScrollState);
      window.removeEventListener("resize", syncScrollState);
      ro?.disconnect();
    };
  }, [entries.length, syncScrollState]);

  // Smooth horizontal auto-scroll that loops cleanly and yields immediately to user interaction.
  useEffect(() => {
    if (!isAutoScrollActive || prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (Date.now() < manualCooldownRef.current) return;
      const el = scrollerRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 8) return;
      const firstCard = el.firstElementChild as HTMLElement | null;
      const step = Math.max(210, firstCard ? firstCard.offsetWidth + 20 : 252);
      if (el.scrollLeft >= maxScroll - 12) {
        if (typeof el.scrollTo === "function") {
          el.scrollTo({ left: 0, behavior: "smooth" });
        } else {
          el.scrollLeft = 0;
        }
      } else if (typeof el.scrollBy === "function") {
        el.scrollBy({ left: step, behavior: "smooth" });
      } else {
        el.scrollLeft = Math.min(maxScroll, el.scrollLeft + step);
      }
      syncScrollState();
    }, AUTO_SCROLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isAutoScrollActive, syncScrollState]);

  if (!entries.length) return null;

  const pauseAfterManualAction = () => {
    manualCooldownRef.current = Date.now() + AUTO_SCROLL_MANUAL_COOLDOWN_MS;
  };

  const scrollBy = (dir: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el) return;
    pauseAfterManualAction();
    const step = Math.max(260, Math.round(el.clientWidth * 0.78));
    if (typeof el.scrollBy === "function") {
      el.scrollBy({ left: dir * step, behavior: "smooth" });
    } else {
      el.scrollLeft += dir * step;
    }
  };

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = scrollerRef.current;
    if (!el) return;
    pauseAfterManualAction();
    dragRef.current = { active: true, startX: e.clientX, startScroll: el.scrollLeft, moved: false };
    setDragging(true);
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const el = scrollerRef.current;
    if (!d.active || !el) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 6) d.moved = true;
    if (d.moved) el.scrollLeft = d.startScroll - dx;
  };

  const endDrag = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
    pauseAfterManualAction();
  };

  const onClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      dragRef.current.moved = false;
    }
  };

  const showDesktopArrows = entries.length > 2 || canPrev || canNext;

  return (
    <div
      className="relative"
      data-testid="instagram-reels"
      data-autoscroll={isAutoScrollActive ? "running" : "paused"}
      onKeyDown={(e) => {
        if (lightboxReelId) return;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          scrollBy(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          scrollBy(1);
        }
      }}
    >
      <div
        className="relative"
        onMouseEnter={() => setInteractionPaused(true)}
        onMouseLeave={() => {
          setInteractionPaused(false);
          setHoveredReelId(null);
        }}
        onFocus={() => setInteractionPaused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setInteractionPaused(false);
            setHoveredReelId(null);
          }
        }}
        onTouchStart={() => {
          setInteractionPaused(true);
          pauseAfterManualAction();
        }}
        onTouchEnd={() => {
          setInteractionPaused(false);
          pauseAfterManualAction();
        }}
      >
        {/* Subtle desktop edge fade masks hinting more cards off-screen */}
        {canPrev ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-12 bg-gradient-to-r from-background to-transparent md:block"
          />
        ) : null}
        {canNext ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden w-12 bg-gradient-to-l from-background to-transparent md:block"
          />
        ) : null}

        <div
          ref={scrollerRef}
          role="list"
          aria-label="Instagram Reels and Posts"
          tabIndex={0}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={endDrag}
          onMouseLeave={endDrag}
          onClickCapture={onClickCapture}
          className={cn(
            "-mx-4 flex touch-pan-x gap-3.5 overflow-x-auto px-4 py-2 [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:-mx-6 sm:gap-5 sm:px-6 [&::-webkit-scrollbar]:hidden",
            dragging ? "cursor-grabbing select-none" : "cursor-grab snap-x snap-mandatory scroll-smooth",
          )}
        >
          {entries.map(({ item, parsed, cover, previewVideo }) => (
            <InstagramCard
              key={item.id}
              item={item}
              parsed={parsed}
              cover={cover}
              previewVideo={previewVideo}
              isActivePreview={activePreviewId === item.id}
              docHidden={docHidden}
              onRegisterCard={onRegisterCard}
              onHoverChange={onHoverChange}
              onOpenLightbox={setLightboxReelId}
            />
          ))}
        </div>

        {showDesktopArrows ? (
          <>
            <Button
              type="button"
              size="icon"
              variant="outline"
              disabled={!canPrev}
              onClick={() => scrollBy(-1)}
              aria-label="Previous Instagram posts"
              data-testid="instagram-prev"
              className="press-effect absolute top-[42%] -left-4 z-20 hidden size-11 -translate-y-1/2 rounded-full border-border bg-card/95 text-navy shadow-elevated backdrop-blur-md transition-[opacity,transform,background-color] hover:bg-card disabled:opacity-35 md:inline-flex dark:text-foreground"
            >
              <ChevronLeftIcon className="size-5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              disabled={!canNext}
              onClick={() => scrollBy(1)}
              aria-label="Next Instagram posts"
              data-testid="instagram-next"
              className="press-effect absolute top-[42%] -right-4 z-20 hidden size-11 -translate-y-1/2 rounded-full border-border bg-card/95 text-navy shadow-elevated backdrop-blur-md transition-[opacity,transform,background-color] hover:bg-card disabled:opacity-35 md:inline-flex dark:text-foreground"
            >
              <ChevronRightIcon className="size-5" />
            </Button>
          </>
        ) : null}
      </div>

      {entries.length > 1 ? (
        <div className="mt-3 flex items-center justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAutoScrollPaused((p) => !p)}
            aria-pressed={autoScrollPaused}
            data-testid="instagram-autoscroll-toggle"
            className="h-9 gap-1.5 rounded-lg px-3 text-xs font-medium text-muted-foreground hover:text-foreground whitespace-nowrap"
          >
            {autoScrollPaused ? (
              <>
                <PlayIcon className="size-3.5 fill-current" aria-hidden="true" />
                <span>Resume auto-scroll</span>
              </>
            ) : (
              <>
                <PauseIcon className="size-3.5" aria-hidden="true" />
                <span>Pause auto-scroll</span>
              </>
            )}
          </Button>
        </div>
      ) : null}

      <ReelLightboxModal
        reels={reelEntries}
        activeId={lightboxReelId}
        onClose={() => setLightboxReelId(null)}
        onSelect={setLightboxReelId}
      />
    </div>
  );
}

export function FollowInstagramButton({
  href = INSTAGRAM_PROFILE_URL,
  label = "Follow on Instagram",
  className,
}: {
  href?: string;
  label?: string;
  className?: string;
}) {
  return (
    <Button
      asChild
      size="default"
      className={cn(
        "press-effect h-11 rounded-full bg-[linear-gradient(135deg,#f09433_0%,#e6683c_25%,#dc2743_55%,#cc2366_80%,#bc1888_100%)] px-5 font-semibold text-white shadow-[0_10px_24px_-12px_rgb(220_39_67/0.65)] transition-[transform,opacity,box-shadow] duration-200 hover:-translate-y-0.5 hover:opacity-95 hover:text-white whitespace-nowrap shrink-0",
        className,
      )}
      data-testid="instagram-follow"
    >
      <a href={href} target="_blank" rel="noopener noreferrer">
        <InstagramGlyph className="size-4 shrink-0" />
        <span>{label}</span>
        <ArrowUpRightIcon className="size-4 shrink-0" aria-hidden="true" />
      </a>
    </Button>
  );
}

/**
 * Shown on the landing page when no individual Instagram Reels/posts have been added yet
 * in Admin → Media. Displays zero fake posts — links cleanly to the official profile.
 */
export function InstagramProfileCard({
  profileUrl = INSTAGRAM_PROFILE_URL,
  title,
  body,
  ctaLabel,
}: {
  profileUrl?: string;
  title: string;
  body: string;
  ctaLabel: string;
}) {
  return (
    <div
      className="liquid-card flex flex-col items-start justify-between gap-5 rounded-2xl p-6 sm:p-8 lg:flex-row lg:items-center"
      data-testid="landing-instagram-empty"
    >
      <div className="flex items-start gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#f09433_0%,#dc2743_55%,#bc1888_100%)] text-white shadow-sm">
          <InstagramGlyph className="size-6" />
        </span>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground">
            <span>{INSTAGRAM_HANDLE}</span>
            <span aria-hidden="true"> · </span>
            <span>Official Instagram</span>
          </p>
          <h3 className="text-lg font-semibold text-navy dark:text-foreground">{title}</h3>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{body}</p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <FollowInstagramButton href={profileUrl} label={ctaLabel} />
      </div>
    </div>
  );
}
