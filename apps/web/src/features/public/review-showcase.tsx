"use client";

import type { CustomerReviewSummary, PublicCustomerReview } from "@lsc/server";
import { StarIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { CustomerReviewForm, CustomerReviewList } from "./customer-reviews";
import { Stars } from "./reviews";

/** Recomputes the summary after a review was just published on this page. */
export function addToSummary(s: CustomerReviewSummary, rating: number): CustomerReviewSummary {
  const count = s.count + 1;
  const sum = (s.average ?? 0) * s.count + rating;
  const distribution = [...s.distribution] as CustomerReviewSummary["distribution"];
  distribution[rating - 1] = (distribution[rating - 1] ?? 0) + 1;
  return { count, average: Math.round((sum / count) * 10) / 10, distribution };
}

/**
 * Landing page: genuine website reviews only — exact average, total and star breakdown over all
 * published reviews, the newest reviews (refreshed live), and the form to add one.
 */
export function ReviewShowcase({ initialReviews, initialSummary }: { initialReviews: PublicCustomerReview[]; initialSummary: CustomerReviewSummary }) {
  const { t } = useI18n();
  const [reviews, setReviews] = useState(initialReviews);
  const [summary, setSummary] = useState(initialSummary);

  const refresh = useCallback(async () => {
    const [list, sum] = await Promise.all([runCommand<PublicCustomerReview[]>("listApprovedCustomerReviews", {}), runCommand<CustomerReviewSummary>("getCustomerReviewSummary", {})]);
    if (list.ok && Array.isArray(list.data)) setReviews(list.data);
    if (sum.ok && sum.data && typeof sum.data.count === "number") setSummary(sum.data);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 300_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const onPublished = (r: PublicCustomerReview) => {
    setReviews((list) => (list.some((x) => x.id === r.id) ? list : [r, ...list]));
    setSummary((s) => addToSummary(s, r.rating));
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]" data-testid="review-showcase">
      <div className="space-y-6">
        <div className="flex flex-col gap-6 rounded-2xl border border-border bg-card p-5 shadow-xs sm:flex-row sm:items-center" data-testid="review-summary">
          <div className="text-center sm:w-40 sm:shrink-0">
            {summary.average !== null ? (
              <>
                <p className="text-5xl font-bold tracking-tight tabular-nums" data-testid="review-average">{summary.average.toFixed(1)}</p>
                <Stars rating={Math.round(summary.average)} className="mt-1 justify-center" />
                <p className="mt-1 text-xs text-muted-foreground" data-testid="review-count">{t("customerReviews.basedOn", { count: summary.count })}</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("customerReviews.noReviewsYet")}</p>
            )}
          </div>
          {summary.count > 0 ? (
            <ul className="flex-1 space-y-1.5" aria-label="Rating breakdown">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = summary.distribution[n - 1] ?? 0;
                const pct = summary.count ? Math.round((c / summary.count) * 100) : 0;
                return (
                  <li key={n} className="flex items-center gap-2 text-xs">
                    <span className="flex w-7 items-center gap-0.5 tabular-nums">{n}<StarIcon className="size-3 fill-warning text-warning" aria-hidden /></span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="presentation">
                      <span className={cn("block h-full rounded-full bg-warning transition-[width] duration-500")} style={{ width: `${pct}%` }} />
                    </span>
                    <span className="w-8 text-right text-muted-foreground tabular-nums" aria-label={`${c} reviews with ${n} stars`}>{c}</span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
        {reviews.length ? <CustomerReviewList reviews={reviews.slice(0, 6)} /> : null}
      </div>
      <CustomerReviewForm compact onPublished={onPublished} />
    </div>
  );
}
