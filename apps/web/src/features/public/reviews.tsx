"use client";

import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  MessageSquareReplyIcon,
  SearchIcon,
  StarIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SectionHeading } from "@/features/public/section";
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

export interface ReviewSummary {
  count: number;
  rated: number;
  average: number | null;
  /** Reviews per star, index 0 = 1★ … 4 = 5★. */
  distribution: [number, number, number, number, number];
}

export function computeReviewSummary(list: ReviewItem[]): ReviewSummary {
  const rated = list.filter((r) => typeof r.rating === "number" && r.rating >= 1 && r.rating <= 5);
  const distribution: ReviewSummary["distribution"] = [0, 0, 0, 0, 0];
  for (const r of rated) distribution[r.rating! - 1] = (distribution[r.rating! - 1] ?? 0) + 1;
  const average = rated.length ? Math.round((rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length) * 10) / 10 : null;
  return { count: list.length, rated: rated.length, average, distribution };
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

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function formatLocalizedDate(raw: string | null | undefined, locale: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!ISO_DATE_RE.test(trimmed)) return trimmed;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : `${locale}-IN`, {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

function dateText(r: ReviewItem, locale: string): string | null {
  return formatLocalizedDate(r.dateLabel, locale) ?? formatLocalizedDate(r.publishedAt, locale);
}

export function ReviewCard({ review, clamp = false, className }: { review: ReviewItem; clamp?: boolean; className?: string }) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const date = dateText(review, locale);
  const replyDate = formatLocalizedDate(review.ownerReply?.dateLabel, locale);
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
            <MessageSquareReplyIcon className="size-3.5 shrink-0" /> {t("reviews.ownerResponse")}
            {replyDate ? ` · ${replyDate}` : ""}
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
  // to keep phones smooth); every review can also be browsed in the "View All Google Reviews" modal.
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
    // Older browsers without IntersectionObserver simply keep animating.
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => run(entries.some((e) => e.isIntersecting)));
    if (io) io.observe(el);
    else run(true);
    const onResize = () => {
      half = el.scrollWidth / 2;
    };
    window.addEventListener("resize", onResize);
    return () => {
      io?.disconnect();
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
          <div key={`${r.id}-${i}`} data-review-slide className="w-[85%] shrink-0 snap-start sm:w-[350px]" aria-hidden={i >= shown.length || undefined}>
            <ReviewCard review={r} clamp className={i >= shown.length ? "pointer-events-none" : undefined} />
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

/** Modal listing every genuine Google review with rating distribution, star filter, and search. */
function AllGoogleReviewsDialog({
  open,
  onOpenChange,
  reviews,
  summary,
  source,
  lastSyncedAt,
  googleProfileUrl,
  googleReviewUrl,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reviews: ReviewItem[];
  summary: ReviewSummary;
  source: "google" | "database" | "historical";
  lastSyncedAt: string | null;
  googleProfileUrl: string;
  googleReviewUrl: string;
}) {
  const { t, locale } = useI18n();
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(24);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reviews.filter((r) => {
      if (starFilter !== null && r.rating !== starFilter) return false;
      if (!q) return true;
      return (
        r.reviewerName.toLowerCase().includes(q) ||
        (r.text ?? "").toLowerCase().includes(q) ||
        (r.ownerReply?.text ?? "").toLowerCase().includes(q)
      );
    });
  }, [reviews, starFilter, query]);

  const syncedDate = formatLocalizedDate(lastSyncedAt, locale);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[88dvh] w-[calc(100%-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl p-0"
        data-testid="all-google-reviews-dialog"
      >
        <div className="border-b border-border bg-card px-5 py-4 sm:px-6">
          <DialogHeader className="pr-8">
            <p className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <GoogleMark className="size-4 shrink-0" />
              <span className="text-foreground">{t("reviews.eyebrow")}</span>
              {source === "google" ? (
                <span className="text-muted-foreground">· Live Google Business Profile</span>
              ) : null}
            </p>
            <DialogTitle className="mt-1 text-xl font-semibold text-navy dark:text-foreground">
              {t("homeHero.reviewsTitle")}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              {t("homePage.reviewsDesc")}
              {syncedDate ? ` · Updated ${syncedDate}` : ""}
            </DialogDescription>
          </DialogHeader>

          {summary.average !== null ? (
            <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-border bg-muted/35 p-4 sm:grid-cols-[auto_1fr] sm:items-center">
              <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-1 sm:pr-4">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums text-navy dark:text-foreground">
                    {summary.average.toFixed(1)}
                  </span>
                  <span className="text-xs text-muted-foreground">/ 5</span>
                </div>
                <Stars rating={Math.round(summary.average)} />
                <p className="text-xs text-muted-foreground tabular-nums">
                  {summary.rated} {summary.rated === 1 ? "review" : "reviews"}
                </p>
              </div>
              <div className="space-y-1.5">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = summary.distribution[star - 1] ?? 0;
                  const pct = summary.rated > 0 ? Math.round((count / summary.rated) * 100) : 0;
                  const active = starFilter === star;
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => {
                        setStarFilter((cur) => (cur === star ? null : star));
                        setVisibleCount(24);
                      }}
                      data-testid={`reviews-filter-star-${star}`}
                      aria-pressed={active}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-md px-1.5 py-0.5 text-xs transition-colors",
                        active ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      <span className="w-6 shrink-0 text-left tabular-nums">{star}★</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-warning transition-[width] duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                      <span className="w-8 shrink-0 text-right tabular-nums">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleCount(24);
                }}
                placeholder="Search customer reviews..."
                aria-label="Search customer reviews"
                className="h-9 pl-9 text-sm"
                data-testid="all-reviews-search"
              />
            </div>
            {starFilter !== null ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setStarFilter(null)}>
                Clear {starFilter}★ filter
              </Button>
            ) : null}
            <Button asChild size="sm" variant="outline">
              <a href={googleProfileUrl} target="_blank" rel="noopener noreferrer">
                Open on Google <ExternalLinkIcon className="size-3.5" />
              </a>
            </Button>
            <Button asChild size="sm">
              <a href={googleReviewUrl} target="_blank" rel="noopener noreferrer">
                <StarIcon className="size-3.5" /> {t("reviews.writeGoogle")}
              </a>
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-background/60 p-5 sm:p-6">
          {filtered.length > 0 ? (
            <>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {filtered.slice(0, visibleCount).map((r) => (
                  <ReviewCard key={r.id} review={r} />
                ))}
              </div>
              {filtered.length > visibleCount ? (
                <div className="mt-5 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setVisibleCount((n) => n + 24)}
                  >
                    Load more reviews ({filtered.length - visibleCount} remaining)
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No matching Google reviews found.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface PublicReviewsPayload {
  reviews?: ReviewItem[];
  source?: "google" | "database" | "historical";
  summary?: ReviewSummary;
  lastSyncedAt?: string | null;
}

const REFRESH_INTERVAL_MS = 300_000;
const VISIBILITY_STALE_MS = 120_000;

/**
 * Full live Google Business Profile Reviews section for the landing page:
 * keeps rating badge, total review count, carousel, and "View All Google Reviews" modal synchronized
 * with live Google Business Profile data while preserving cached reviews during temporary outages.
 */
export function LiveGoogleReviewsSection({
  initialReviews,
  initialSummary,
  initialSource = "historical",
  initialLastSyncedAt = null,
  googleProfileUrl,
  googleReviewUrl,
}: {
  initialReviews: ReviewItem[];
  initialSummary: ReviewSummary;
  initialSource?: "google" | "database" | "historical";
  initialLastSyncedAt?: string | null;
  googleProfileUrl: string;
  googleReviewUrl: string;
}) {
  const { t } = useI18n();
  const [reviews, setReviews] = useState<ReviewItem[]>(initialReviews);
  const [summary, setSummary] = useState<ReviewSummary>(initialSummary);
  const [source, setSource] = useState<"google" | "database" | "historical">(initialSource);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(initialLastSyncedAt);
  const [allOpen, setAllOpen] = useState(false);
  const lastFetchedRef = useRef<number>(0);
  const hasCachedRef = useRef<boolean>(initialReviews.length > 0);

  const refresh = useCallback(async () => {
    try {
      const res = await runCommand<PublicReviewsPayload>("listPublicReviews", {});
      if (!res.ok || !Array.isArray(res.data?.reviews)) return;
      const incoming = res.data.reviews;
      // Graceful cached fallback: never blank out genuine cached reviews if a transient empty payload arrives.
      if (incoming.length === 0 && hasCachedRef.current) return;
      lastFetchedRef.current = Date.now();
      if (incoming.length > 0) hasCachedRef.current = true;
      setReviews(incoming);
      setSummary(res.data.summary ?? computeReviewSummary(incoming));
      if (res.data.source) setSource(res.data.source);
      if (res.data.lastSyncedAt !== undefined) setLastSyncedAt(res.data.lastSyncedAt ?? null);
    } catch {
      // Preserve cached reviews & rating silently if live fetch is temporarily unavailable.
    }
  }, []);

  // If SSR returned empty (e.g. cold cache timeout), perform one immediate background recovery fetch.
  useEffect(() => {
    lastFetchedRef.current = Date.now();
    if (initialReviews.length === 0) {
      const id = window.setTimeout(() => {
        void refresh();
      }, 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [initialReviews.length, refresh]);

  // Refresh every 5 minutes while visible and when returning to a stale tab (>2 min).
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, REFRESH_INTERVAL_MS);
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastFetchedRef.current >= VISIBILITY_STALE_MS) {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 inline-flex flex-wrap items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground">
            <GoogleMark className="size-4 shrink-0" />
            <span className="text-foreground">{t("reviews.eyebrow")}</span>
            {source === "google" ? (
              <span className="font-normal text-muted-foreground" data-testid="google-live-source">
                · Google Business Profile
              </span>
            ) : null}
          </p>
          <SectionHeading
            title={t("homeHero.reviewsTitle")}
            description={t("homePage.reviewsDesc")}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {summary.average !== null ? (
            <div
              className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-sm shadow-2xs"
              data-testid="landing-google-rating"
            >
              <GoogleMark className="size-4 shrink-0" />
              <span className="text-xl font-bold tabular-nums">{summary.average.toFixed(1)}</span>
              <Stars rating={Math.round(summary.average)} />
              <span className="text-xs text-muted-foreground tabular-nums">({summary.rated})</span>
            </div>
          ) : null}
          {reviews.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAllOpen(true)}
              data-testid="view-all-google-reviews"
            >
              {t("reviews.viewAllGoogle")} <ArrowRightIcon className="size-4" />
            </Button>
          ) : (
            <Button asChild size="sm" variant="outline">
              <a
                href={googleProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="view-all-google-reviews"
              >
                {t("reviews.viewAllGoogle")} <ExternalLinkIcon className="size-4" />
              </a>
            </Button>
          )}
          <Button asChild size="sm">
            <a href={googleReviewUrl} target="_blank" rel="noopener noreferrer" data-testid="write-google-review">
              <StarIcon className="size-4" /> {t("reviews.writeGoogle")}
            </a>
          </Button>
        </div>
      </div>

      <div className="mt-8">
        {reviews.length > 0 ? <ReviewsMarquee reviews={reviews} /> : null}
      </div>

      <AllGoogleReviewsDialog
        open={allOpen}
        onOpenChange={setAllOpen}
        reviews={reviews}
        summary={summary}
        source={source}
        lastSyncedAt={lastSyncedAt}
        googleProfileUrl={googleProfileUrl}
        googleReviewUrl={googleReviewUrl}
      />
    </>
  );
}

/** Homepage Google reviews carousel with periodic live refresh and cached fallback. */
export function LiveHomeReviewsSection({ initialGoogleReviews }: { initialGoogleReviews: ReviewItem[] }) {
  const [googleReviews, setGoogleReviews] = useState<ReviewItem[]>(initialGoogleReviews);

  const refresh = useCallback(async () => {
    try {
      const res = await runCommand<{ reviews?: ReviewItem[] }>("listPublicReviews", {});
      if (res.ok && Array.isArray(res.data?.reviews) && (res.data.reviews.length > 0 || initialGoogleReviews.length === 0)) {
        setGoogleReviews(res.data.reviews);
      }
    } catch {
      // Keep cached server-rendered reviews when live refresh is temporarily unavailable.
    }
  }, [initialGoogleReviews.length]);

  // Reviews change at most daily (Google sync) — refresh every 5 minutes.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  // Until Google reviews are synced the section shows just its heading and action buttons.
  return googleReviews.length > 0 ? <ReviewsMarquee reviews={googleReviews} /> : null;
}
