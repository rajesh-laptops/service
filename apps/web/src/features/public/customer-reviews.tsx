"use client";

import type { PublicCustomerReview } from "@lsc/server";
import { submitCustomerReviewSchema, toFieldErrors } from "@lsc/validation";
import {
  CheckCircle2Icon,
  EyeIcon,
  Loader2Icon,
  MessageSquareQuoteIcon,
  RefreshCwIcon,
  StarIcon,
} from "lucide-react";
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { newRequestId, runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils/format";
import { Stars } from "./reviews";

/** Approved feedback submitted on this website — always labelled as website feedback, never as Google reviews. */
export function CustomerReviewList({ reviews }: { reviews: PublicCustomerReview[] }) {
  const { t, locale } = useI18n();
  if (!reviews.length) return <p className="text-sm text-muted-foreground">{t("customerReviews.empty")}</p>;
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="customer-review-list">
      {reviews.map((r) => (
        <li
          key={r.id}
          className="animate-card-enter card-interactive rounded-xl border border-border bg-card p-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary"
              >
                {r.name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <p className="truncate font-semibold text-foreground">{r.name}</p>
            </div>
            <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {t("customerReviews.badge")}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Stars rating={r.rating} />
            {r.createdAtMs ? (
              <span className="text-xs text-muted-foreground">{formatDate(new Date(r.createdAtMs), locale)}</span>
            ) : null}
          </div>
          <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-foreground/90">{r.message}</p>
        </li>
      ))}
    </ul>
  );
}

/** Real-time polling wrapper over approved customer reviews using the public command endpoint. */
export function LiveCustomerReviewList({ initialReviews }: { initialReviews: PublicCustomerReview[] }) {
  const { t } = useI18n();
  const [reviews, setReviews] = useState<PublicCustomerReview[]>(initialReviews);
  const [refreshing, setRefreshing] = useState(false);

  const syncNow = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const res = await runCommand<PublicCustomerReview[]>("listApprovedCustomerReviews", {});
      if (res.ok && Array.isArray(res.data)) {
        setReviews(res.data);
      }
    } finally {
      if (manual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void syncNow(false);
    }, 300_000);
    let lastFocus = 0;
    const onFocus = () => {
      if (Date.now() - lastFocus < 60_000) return;
      lastFocus = Date.now();
      void syncNow(false);
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [syncNow]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{t("customerReviews.realtimeNote")}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 px-2.5 text-xs"
          onClick={() => void syncNow(true)}
          disabled={refreshing}
        >
          <RefreshCwIcon className={cn("size-3.5", refreshing && "animate-spin")} />
          {t("common.refresh")}
        </Button>
      </div>
      <CustomerReviewList reviews={reviews} />
    </div>
  );
}

export function CustomerReviewForm({ compact = false, onPublished }: { compact?: boolean; onPublished?: (r: PublicCustomerReview) => void } = {}) {
  const { t, locale } = useI18n();
  const uid = useId();
  const [name, setName] = useState("");
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [requestId] = useState(newRequestId);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [published, setPublished] = useState(false);
  const err = (k: string) => {
    const m = errors[k]?.[0];
    return m ? (m.startsWith("validation.") ? t(m as TranslationKey) : m) : null;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    const input = { name, rating, message, website, clientRequestId: requestId };
    const parsed = submitCustomerReviewSchema.safeParse(input);
    if (!parsed.success) return setErrors(toFieldErrors(parsed.error));
    setErrors({});
    setServerError(null);
    setState("sending");
    const res = await runCommand<{ published?: boolean; review?: PublicCustomerReview | null }>("submitCustomerReview", input);
    if (res.ok) {
      setPublished(!!res.data?.published);
      if (res.data?.published && res.data.review) onPublished?.(res.data.review);
      return setState("done");
    }
    setState("idle");
    setErrors(res.error.fieldErrors ?? {});
    setServerError(res.error.message);
  };

  const previewName = name.trim() || t("customerReviews.previewNamePlaceholder");
  const previewMessage = message.trim() || t("customerReviews.previewMsgPlaceholder");
  const todayFormatted = formatDate(new Date(), locale);

  return (
    <div id="review-preview" className="space-y-4" data-testid="review-preview-studio">
      {/* Live interactive review preview card */}
      <div hidden={compact || state === "done"} className="rounded-2xl border border-primary/25 bg-primary-soft/35 p-4 shadow-xs" data-testid="live-review-preview">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <EyeIcon className="size-3.5" aria-hidden="true" />
            {t("customerReviews.livePreview")}
          </p>
          <span className="text-[11px] text-muted-foreground">{t("customerReviews.previewHint")}</span>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary"
              >
                {previewName.charAt(0).toUpperCase()}
              </span>
              <p className="truncate font-semibold text-foreground">{previewName}</p>
            </div>
            <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {t("customerReviews.badge")}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Stars rating={rating > 0 ? rating : null} />
            <span className="text-xs text-muted-foreground">{todayFormatted}</span>
          </div>
          <p
            className={cn(
              "mt-2.5 whitespace-pre-line text-sm leading-relaxed",
              message.trim() ? "text-foreground/90" : "italic text-muted-foreground",
            )}
          >
            {previewMessage}
          </p>
        </div>
      </div>

      {state === "done" ? (
        <div
          role="status"
          className="flex flex-col items-center gap-2 rounded-2xl border border-success/40 bg-success/5 p-6 text-center"
        >
          <CheckCircle2Icon className="size-8 text-success" aria-hidden />
          <p className="font-medium text-foreground" data-testid="review-success">{published ? t("customerReviews.successPublished") : t("customerReviews.success")}</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-xs">
          <h3 className="flex items-center gap-2 font-semibold text-foreground">
            <MessageSquareQuoteIcon className="size-5 text-primary" aria-hidden /> {t("customerReviews.writeTitle")}
          </h3>
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-name`} className="text-sm font-medium">
              {t("customerReviews.name")}
            </label>
            <Input
              id={`${uid}-name`}
              autoComplete="name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={!!err("name") || undefined}
            />
            {err("name") ? <p className="text-xs text-destructive">{err("name")}</p> : null}
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">{t("customerReviews.rating")}</legend>
            <div className="flex gap-1" role="radiogroup" aria-label={t("customerReviews.rating")}>
              {[1, 2, 3, 4, 5].map((n) => (
                <label
                  key={n}
                  className="cursor-pointer rounded-md p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                >
                  <input
                    type="radio"
                    name={`${uid}-rating`}
                    value={n}
                    checked={rating === n}
                    onChange={() => setRating(n)}
                    className="sr-only"
                    aria-label={t("customerReviews.ratingOption", { count: n })}
                  />
                  <StarIcon
                    className={cn(
                      "size-7 transition-colors",
                      n <= rating ? "fill-warning text-warning" : "text-muted-foreground/40 hover:text-warning",
                    )}
                    aria-hidden
                  />
                </label>
              ))}
            </div>
            {err("rating") ? <p className="text-xs text-destructive">{err("rating")}</p> : null}
          </fieldset>
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-msg`} className="text-sm font-medium">
              {t("customerReviews.message")}
            </label>
            <Textarea
              id={`${uid}-msg`}
              rows={4}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              aria-invalid={!!err("message") || undefined}
            />
            {err("message") ? <p className="text-xs text-destructive">{err("message")}</p> : null}
          </div>
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          {serverError ? (
            <p role="alert" className="text-sm text-destructive">
              {serverError}
            </p>
          ) : null}
          <Button type="submit" disabled={state === "sending"}>
            {state === "sending" ? <Loader2Icon className="animate-spin" /> : null}{" "}
            {state === "sending" ? t("customerReviews.sending") : t("customerReviews.submit")}
          </Button>
        </form>
      )}
    </div>
  );
}
