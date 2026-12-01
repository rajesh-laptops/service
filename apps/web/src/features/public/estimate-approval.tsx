"use client";

import type { PublicEstimateApprovalView } from "@lsc/shared-types";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ClockIcon,
  Loader2Icon,
  LockKeyholeIcon,
  MessageCircleIcon,
  PhoneIcon,
  XCircleIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BUSINESS_DEFAULTS, prettyPhone, telHref, waHref } from "@/config/business";
import { runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, formatDateTime } from "@/lib/utils/format";

export function EstimateApprovalClient({ token }: { token: string }) {
  const { t, locale } = useI18n();
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<PublicEstimateApprovalView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [confirmReject, setConfirmReject] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState<"approve" | "reject" | null>(null);

  useEffect(() => {
    let active = true;
    void runCommand<PublicEstimateApprovalView>("getEstimateByApprovalToken", { token }).then((res) => {
      if (!active) return;
      if (res.ok) {
        setView(res.data);
        setError(null);
      } else {
        setView(null);
        setError(res.error.code === "RATE_LIMITED" ? t("errors.rateLimited") : res.error.message || t("errors.generic"));
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [token, t]);

  const submitDecision = async (decision: "approve" | "reject") => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await runCommand<{ decision: "approve" | "reject"; repairId: string }>("decideEstimateByToken", {
        token,
        decision,
        note: note.trim() || undefined,
      });
      if (res.ok) {
        setCompleted(decision);
        setConfirmReject(false);
        setView((prev) =>
          prev
            ? {
                ...prev,
                state: "USED",
                decision,
                decidedAt: new Date().toISOString(),
              }
            : prev,
        );
      } else {
        setError(res.error.message || t("errors.generic"));
        const refreshed = await runCommand<PublicEstimateApprovalView>("getEstimateByApprovalToken", { token });
        if (refreshed.ok) setView(refreshed.data);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center" data-testid="approve-loading">
        <Loader2Icon className="size-6 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{t("approve.loading")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="estimate-approval-page">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive-soft p-3.5 text-sm text-destructive-soft-foreground"
          data-testid="approve-error"
        >
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
          <p>{error}</p>
        </div>
      ) : null}

      {completed ? (
        <div
          className="rounded-xl border border-success/30 bg-success-soft p-5 text-success-soft-foreground"
          data-testid="approve-completed"
        >
          <div className="flex items-start gap-3">
            {completed === "approve" ? (
              <CheckCircle2Icon className="mt-0.5 size-5 shrink-0" />
            ) : (
              <XCircleIcon className="mt-0.5 size-5 shrink-0" />
            )}
            <div className="space-y-1">
              <p className="font-semibold">
                {completed === "approve" ? t("approve.approvedSuccess") : t("approve.rejectedSuccess")}
              </p>
              {view?.repairId ? (
                <p className="text-xs opacity-90">
                  {t("track.repairId")}: <span className="font-mono font-semibold">{view.repairId}</span>
                </p>
              ) : null}
            </div>
          </div>
          {view?.repairId ? (
            <div className="mt-4">
              <Button asChild size="sm" variant="secondary">
                <Link href={`/track?id=${encodeURIComponent(view.repairId)}`}>{t("approve.backToTrack")}</Link>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {view && view.state !== "VALID" && !completed ? (
        <div className="rounded-xl border border-border bg-card p-6 text-center shadow-xs" data-testid="approve-status-card">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning">
            <LockKeyholeIcon className="size-5" />
          </span>
          <p className="mt-3 text-base font-semibold text-foreground">{view.message}</p>
          {view.decidedAt ? (
            <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(view.decidedAt, locale)}</p>
          ) : null}
          <p className="mx-auto mt-2 max-w-md text-xs text-muted-foreground">{t("approve.contactForNewLink")}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {view.repairId ? (
              <Button asChild size="sm">
                <Link href={`/track?id=${encodeURIComponent(view.repairId)}`}>{t("approve.backToTrack")}</Link>
              </Button>
            ) : null}
            <Button asChild size="sm" variant="outline">
              <a href={telHref(BUSINESS_DEFAULTS.phones[0])}>
                <PhoneIcon className="size-3.5" /> {prettyPhone(BUSINESS_DEFAULTS.phones[0])}
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a
                href={waHref(
                  BUSINESS_DEFAULTS.whatsappNumber,
                  `Hello Rajesh Laptop Repairs, please send a fresh estimate approval link${view.repairId ? ` for ${view.repairId}` : ""}.`,
                )}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircleIcon className="size-3.5" /> WhatsApp
              </a>
            </Button>
          </div>
        </div>
      ) : null}

      {view?.estimate ? (
        <div className="rounded-xl border border-border bg-card p-5 shadow-xs" data-testid="approve-estimate-card">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
            <div>
              {view.repairId ? (
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">{view.repairId}</p>
              ) : null}
              <p className="font-semibold text-foreground">
                {t("track.estimate")} {view.estimate.code} · v{view.estimate.version}
              </p>
              {view.laptop ? <p className="text-xs text-muted-foreground">{view.laptop}</p> : null}
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p>{t(`status.estimate.${view.estimate.status}` as TranslationKey)}</p>
              <p>
                {t("estimate.validUntil")} {formatDate(`${view.estimate.validUntil}T12:00:00+05:30`, locale)}
              </p>
            </div>
          </div>

          <table className="mt-3 w-full text-sm">
            <tbody>
              {view.estimate.lines.map((l, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  <td className="py-2">
                    {l.description} <span className="text-xs text-muted-foreground">× {l.quantity}</span>
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    <Money paise={l.quantity * l.unitPricePaise} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="mt-3 space-y-1 text-sm">
            {view.estimate.discountPaise > 0 ? (
              <div className="flex justify-between">
                <dt>{t("estimate.discount")}</dt>
                <dd className="tabular-nums">
                  − <Money paise={view.estimate.discountPaise} />
                </dd>
              </div>
            ) : null}
            <div className="flex justify-between">
              <dt>{t("estimate.tax", { rate: view.estimate.taxRateBps / 100 })}</dt>
              <dd className="tabular-nums">
                <Money paise={view.estimate.taxPaise} />
              </dd>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <dt>{t("estimate.total")}</dt>
              <dd className="tabular-nums">
                <Money paise={view.estimate.totalPaise} />
              </dd>
            </div>
          </dl>

          {view.estimate.notes ? (
            <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{view.estimate.notes}</p>
          ) : null}

          {view.state === "VALID" && !completed ? (
            <div className="mt-5 space-y-4 border-t border-border pt-4">
              {view.expiresAt ? (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ClockIcon className="size-3.5 text-primary" />
                  {t("approve.expiresAt", { time: formatDateTime(view.expiresAt, locale) })}
                </p>
              ) : null}

              <div className="grid gap-1.5">
                <Label htmlFor="approval-note">{t("approve.noteLabel")}</Label>
                <Textarea
                  id="approval-note"
                  rows={2}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t("approve.notePlaceholder")}
                  disabled={submitting}
                />
              </div>

              {confirmReject ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive-soft/50 p-3.5 text-sm">
                  <p className="font-medium text-foreground">{t("estimate.rejectConfirm")}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={submitting}
                      onClick={() => void submitDecision("reject")}
                      data-testid="confirm-reject-token"
                    >
                      {submitting ? <Loader2Icon className="size-4 animate-spin" /> : null}
                      {t("estimate.reject")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => setConfirmReject(false)}
                    >
                      {t("common.cancel")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitDecision("approve")}
                    data-testid="approve-token-btn"
                  >
                    {submitting ? <Loader2Icon className="size-4 animate-spin" /> : <CheckCircle2Icon className="size-4" />}
                    {t("estimate.approve")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting}
                    onClick={() => setConfirmReject(true)}
                    data-testid="reject-token-btn"
                  >
                    <XCircleIcon className="size-4" />
                    {t("estimate.reject")}
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
