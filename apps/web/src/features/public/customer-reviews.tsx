"use client";

import type { PublicCustomerReview } from "@lsc/server";
import { submitCustomerReviewSchema, toFieldErrors } from "@lsc/validation";
import { CheckCircle2Icon, Loader2Icon, MessageSquareQuoteIcon, StarIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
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
    <ul className="grid gap-4 sm:grid-cols-2">
      {reviews.map((r) => (
        <li key={r.id} className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{r.name}</p>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{t("customerReviews.badge")}</span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <Stars rating={r.rating} />
            {r.createdAtMs ? <span className="text-xs text-muted-foreground">{formatDate(new Date(r.createdAtMs), locale)}</span> : null}
          </div>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{r.message}</p>
        </li>
      ))}
    </ul>
  );
}

export function CustomerReviewForm() {
  const { t } = useI18n();
  const uid = useId();
  const [name, setName] = useState("");
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [requestId] = useState(newRequestId);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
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
    const res = await runCommand("submitCustomerReview", input);
    if (res.ok) return setState("done");
    setState("idle");
    setErrors(res.error.fieldErrors ?? {});
    setServerError(res.error.message);
  };

  if (state === "done") {
    return (
      <div role="status" className="flex flex-col items-center gap-2 rounded-xl border border-success/40 bg-success/5 p-6 text-center">
        <CheckCircle2Icon className="size-8 text-success" aria-hidden />
        <p className="font-medium">{t("customerReviews.success")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-xs">
      <h3 className="flex items-center gap-2 font-semibold">
        <MessageSquareQuoteIcon className="size-5 text-primary" aria-hidden /> {t("customerReviews.writeTitle")}
      </h3>
      <div className="space-y-1.5">
        <label htmlFor={`${uid}-name`} className="text-sm font-medium">{t("customerReviews.name")}</label>
        <Input id={`${uid}-name`} autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!err("name") || undefined} />
        {err("name") ? <p className="text-xs text-destructive">{err("name")}</p> : null}
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">{t("customerReviews.rating")}</legend>
        <div className="flex gap-1" role="radiogroup" aria-label={t("customerReviews.rating")}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded-md p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
              <input type="radio" name={`${uid}-rating`} value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" aria-label={t("customerReviews.ratingOption", { count: n })} />
              <StarIcon className={cn("size-7 transition-colors", n <= rating ? "fill-warning text-warning" : "text-muted-foreground/40 hover:text-warning")} aria-hidden />
            </label>
          ))}
        </div>
        {err("rating") ? <p className="text-xs text-destructive">{err("rating")}</p> : null}
      </fieldset>
      <div className="space-y-1.5">
        <label htmlFor={`${uid}-msg`} className="text-sm font-medium">{t("customerReviews.message")}</label>
        <Textarea id={`${uid}-msg`} rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} aria-invalid={!!err("message") || undefined} />
        {err("message") ? <p className="text-xs text-destructive">{err("message")}</p> : null}
      </div>
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      {serverError ? <p role="alert" className="text-sm text-destructive">{serverError}</p> : null}
      <Button type="submit" disabled={state === "sending"}>
        {state === "sending" ? <Loader2Icon className="animate-spin" /> : null} {state === "sending" ? t("customerReviews.sending") : t("customerReviews.submit")}
      </Button>
    </form>
  );
}
