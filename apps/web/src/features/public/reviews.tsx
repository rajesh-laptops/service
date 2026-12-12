"use client";

import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, MessageSquareReplyIcon, StarIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export interface ReviewItem {
  id: string;
  source?: "historical_import" | "google_business_profile";
  reviewerName: string;
  rating: number | null;
  text: string | null;
  dateLabel: string | null;
  publishedAt: string | null;
  ownerReply: { text: string; dateLabel: string | null } | null;
}

export function GoogleMark({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.27v3.09A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.29A7.19 7.19 0 0 1 4.9 12c0-.79.14-1.57.38-2.29V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4.01-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4.01 3.09c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

export function Stars({ rating, className }: { rating: number | null; className?: string }) {
  const { t } = useI18n();
  if (rating === null) return <span className={cn("text-xs text-muted-foreground", className)}>{t("reviews.ratingNotStated")}</span>;
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={t("reviews.ratingLabel", { rating })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} className={cn("size-4", n <= rating ? "fill-warning text-warning" : "text-muted-foreground/35")} aria-hidden="true" />
      ))}
    </span>
  );
}

function dateText(r: ReviewItem, locale: string): string | null {
  if (r.dateLabel) return r.dateLabel;
  if (!r.publishedAt) return null;
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : `${locale}-IN`, { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(r.publishedAt));
}

export function ReviewCard({ review, clamp = false, className }: { review: ReviewItem; clamp?: boolean; className?: string }) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const date = dateText(review, locale);
  const canExpand = Boolean(clamp && review.text && review.text.length > 200);
  const sourceLabel =
    review.source === "google_business_profile"
      ? "Synced from Google Business Profile"
      : review.source === "historical_import"
        ? "Verified Google review import"
        : null;

  return (
    <article className={cn("liquid-card flex h-full flex-col rounded-2xl border border-border bg-card p-5 shadow-xs", className)} data-testid="review-card">
      <header className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
          {review.reviewerName.trim().charAt(0).toUpperCase() || "?"}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate font-semibold text-foreground">{review.reviewerName}</p>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground" title="Google Review">
              <GoogleMark className="size-3" />
              Google
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <Stars rating={review.rating} />
            {date ? <span className="text-xs text-muted-foreground">{date}</span> : null}
          </div>
        </div>
      </header>

      {review.text ? (
        <div className="mt-3">
          <p className={cn("text-sm leading-relaxed text-foreground/90", clamp && !expanded && "line-clamp-5")}>{review.text}</p>
          {canExpand ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-1.5 text-xs font-medium text-primary hover:underline"
            >
              {expanded ? "Read less" : "Read more"}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground italic">{t("reviews.noText")}</p>
      )}

      {review.ownerReply ? (
        <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <MessageSquareReplyIcon className="size-3.5" /> {t("reviews.ownerResponse")}
            {review.ownerReply.dateLabel ? ` · ${review.ownerReply.dateLabel}` : ""}
          </p>
          <p className={cn("mt-1 text-foreground/80", clamp && !expanded && "line-clamp-3")}>{review.ownerReply.text}</p>
        </div>
      ) : null}

      {sourceLabel ? (
        <p className="mt-auto flex items-center gap-1.5 pt-3 text-[11px] text-muted-foreground">
          <GoogleMark className="size-3 shrink-0" />
          <span>{sourceLabel}</span>
        </p>
      ) : null}
    </article>
  );
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    const id = setTimeout(update, 0);
    mq.addEventListener("change", update);
    return () => {
      clearTimeout(id);
      mq.removeEventListener("change", update);
    };
  }, []);
  return reduced;
}

/**
 * Horizontally auto-scrolling review cards. Pauses on hover, keyboard focus and touch; swipe and
 * previous/next buttons work everywhere; no auto-motion when the user prefers reduced motion.
 */
export function ReviewsMarquee({ reviews }: { reviews: ReviewItem[] }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const resumeAt = useRef(0);
  const reduced = usePrefersReducedMotion();
  // The strip scrolls through the newest 60 Google reviews (a loop doubles the cards, so it is capped
  // to keep phones smooth); everything is also on Google via "Read on Google".
  const shown = useMemo(() => reviews.slice(0, 60), [reviews]);
  const loop = shown.length > 2 && !reduced;
  const items = useMemo(() => (loop ? [...shown, ...shown] : shown), [shown, loop]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !loop) return;
    let frame = 0;
    let running = false;
    let last = 0;
    let half = el.scrollWidth / 2;
    const step = (now: number) => {
      const dt = Math.min(64, now - (last || now));
      last = now;
      if (!paused.current && now > resumeAt.current && !document.hidden) {
        el.scrollLeft += dt * 0.04;
        if (el.scrollLeft >= half) el.scrollLeft -= half;
      }
      frame = requestAnimationFrame(step);
    };
    const run = (on: boolean) => {
      if (on === running) return;
      running = on;
      if (on) {
        last = 0;
        half = el.scrollWidth / 2;
        frame = requestAnimationFrame(step);
      } else cancelAnimationFrame(frame);
    };
    // Only animate while the carousel is on screen; off screen it costs nothing.
    const io = new IntersectionObserver((entries) => run(entries.some((e) => e.isIntersecting)));
    io.observe(el);
    const onResize = () => {
      half = el.scrollWidth / 2;
    };
    window.addEventListener("resize", onResize);
    return () => {
      io.disconnect();
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frame);
    };
  }, [loop]);

  const nudge = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>("[data-review-slide]");
    resumeAt.current = performance.now() + 6000;
    el.scrollBy({ left: dir * ((card?.offsetWidth ?? 320) + 16), behavior: reduced ? "auto" : "smooth" });
  };

  if (!reviews.length) return null;
  return (
    <div className="relative" data-testid="reviews-marquee">
      <div
        ref={ref}
        className={cn("-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden", !loop && "snap-x snap-mandatory")}
        onMouseEnter={() => (paused.current = true)}
        onMouseLeave={() => (paused.current = false)}
        onFocusCapture={() => (paused.current = true)}
        onBlurCapture={() => (paused.current = false)}
        onTouchStart={() => (paused.current = true)}
        onTouchEnd={() => {
          paused.current = false;
          resumeAt.current = performance.now() + 6000;
        }}
        role="region"
        aria-roledescription="carousel"
        aria-label={t("reviews.title")}
        tabIndex={0}
      >
        {items.map((r, i) => (
          <div key={`${r.id}-${i}`} data-review-slide className="w-[85%] shrink-0 snap-start sm:w-[350px]" aria-hidden={i >= reviews.length || undefined}>
            <ReviewCard review={r} clamp className={i >= reviews.length ? "pointer-events-none" : undefined} />
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" size="icon" onClick={() => nudge(-1)} aria-label={t("reviews.previous")}>
          <ChevronLeftIcon />
        </Button>
        <Button variant="outline" size="icon" onClick={() => nudge(1)} aria-label={t("reviews.next")}>
          <ChevronRightIcon />
        </Button>
      </div>
    </div>
  );
}

export function GoogleReviewsNotice({ mapUrl }: { mapUrl?: string | null }) {
  const { t } = useI18n();
  const url = mapUrl || BUSINESS_DEFAULTS.mapUrl;
  return (
    <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-border bg-card p-6 shadow-xs sm:flex-row sm:items-center">
      <div className="max-w-xl">
        <p className="flex items-center gap-2 font-semibold text-foreground">
          <GoogleMark className="size-4 shrink-0" />
          <span>{t("reviews.googleTitle")}</span>
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{t("reviews.googleEmpty")}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2.5">
        <Button asChild variant="outline">
          <a href={url} target="_blank" rel="noreferrer">
            {t("reviews.viewOnGoogle")} <ExternalLinkIcon className="size-4" />
          </a>
        </Button>
      </div>
    </div>
  );
}

/** Homepage Google reviews: the newest Google reviews in a carousel, refreshed every few minutes. */
export function LiveHomeReviewsSection({
  initialGoogleReviews,
  mapUrl,
}: {
  initialGoogleReviews: ReviewItem[];
  mapUrl?: string | null;
}) {
  const [googleReviews, setGoogleReviews] = useState<ReviewItem[]>(initialGoogleReviews);

  const refresh = useCallback(async () => {
    const res = await runCommand<{ reviews?: ReviewItem[] }>("listPublicReviews", {});
    if (res.ok && Array.isArray(res.data?.reviews)) setGoogleReviews(res.data.reviews);
  }, []);

  // Reviews change at most daily (Google sync) — refresh every 5 minutes.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 300_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  return googleReviews.length > 0 ? <ReviewsMarquee reviews={googleReviews} /> : <GoogleReviewsNotice mapUrl={mapUrl} />;
}
