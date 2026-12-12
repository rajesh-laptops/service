"use client";

import type { BookingStatus, ServiceStatus } from "@lsc/constants";
import type { PublicRepairTrackingResult } from "@lsc/shared-types";
import {
  CalendarClockIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ClockIcon,
  HelpCircleIcon,
  KeyRoundIcon,
  LaptopIcon,
  Loader2Icon,
  LockKeyholeIcon,
  MessageCircleIcon,
  PhoneIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldCheckIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Money } from "@/components/app/money";
import { BookingStatusBadge } from "@/components/feedback/status-badge";
import { CustomerStatusBadge, CustomerStatusSteps } from "@/features/repairs/customer-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BUSINESS_DEFAULTS, prettyPhone, telHref, waHref } from "@/config/business";
import { runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatLongDate } from "@/lib/utils/format";

// RLR-0001 (current), RLR-XXXX-XXXX (earlier) or an ID set by the shop.
const REPAIR_ID_RE = /^(RLR-\d{4,7}|RLR-[A-Z0-9]{4}-[A-Z0-9]{4}|[A-Z0-9][A-Z0-9-]{2,23}[A-Z0-9])$/;
const APPROVAL_TOKEN_RE = /^[A-Za-z0-9_-]{24,128}$/;

/** Derive real workflow progress percentage (0-100) strictly from actual status without inventing states. */
function trackingProgressPercent(kind: PublicRepairTrackingResult["kind"], status: string): number {
  if (kind === "booking") {
    if (status === "CANCELLED" || status === "CUSTOMER_CANCELLED" || status === "REJECTED") return 0;
    if (status === "CONFIRMED" || status === "RESCHEDULED") return 20;
    return 12;
  }
  const map: Record<string, number> = {
    SERVICE_CREATED: 15,
    LAPTOP_RECEIVED: 20,
    INTAKE_COMPLETED: 25,
    ASSIGNED_TO_TECHNICIAN: 32,
    DIAGNOSIS_PENDING: 38,
    DIAGNOSIS_IN_PROGRESS: 45,
    DIAGNOSIS_COMPLETED: 52,
    ESTIMATE_PREPARED: 56,
    AWAITING_CUSTOMER_APPROVAL: 60,
    APPROVED: 66,
    REPAIR_PENDING: 70,
    REPAIR_IN_PROGRESS: 76,
    PARTS_REQUIRED: 72,
    PARTS_ORDERED: 74,
    PARTS_RECEIVED: 78,
    REPAIR_COMPLETED: 85,
    QUALITY_TESTING: 90,
    TESTING_FAILED: 82,
    TESTING_PASSED: 94,
    READY_FOR_COLLECTION: 96,
    PAYMENT_PENDING: 96,
    PARTIALLY_PAID: 98,
    PAID: 99,
    DELIVERED: 100,
    WARRANTY_ACTIVE: 100,
    CLOSED: 100,
  };
  return map[status] ?? 20;
}

/** Compact entry on the home page: validates Repair ID format and opens /track?id=... */
export function QuickTrack() {
  const { t } = useI18n();
  const router = useRouter();
  const [repairId, setRepairId] = useState("");
  const [error, setError] = useState(false);

  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]"
      data-testid="quick-track"
      onSubmit={(e) => {
        e.preventDefault();
        const normalized = repairId.trim().toUpperCase();
        if (!REPAIR_ID_RE.test(normalized)) {
          setError(true);
          return;
        }
        router.push(`/track?id=${encodeURIComponent(normalized)}`);
      }}
    >
      <div>
        <Label htmlFor="quick-repair-id" className="sr-only">
          {t("track.repairId")}
        </Label>
        <Input
          id="quick-repair-id"
          value={repairId}
          onChange={(e) => {
            setRepairId(e.target.value.toUpperCase());
            setError(false);
          }}
          placeholder="RLR-0001"
          autoComplete="off"
          spellCheck={false}
          className="h-11 font-mono tracking-wider"
          aria-invalid={error || undefined}
        />
        {error ? <p className="animate-tab-enter mt-1 text-xs text-destructive">{t("track.invalidRepairId")}</p> : null}
      </div>
      <Button type="submit" size="lg" className="h-11">
        <SearchIcon className="size-4" /> {t("track.submit")}
      </Button>
    </form>
  );
}

/**
 * Customer Repair Tracking via unique, unpredictable Repair ID (e.g. RLR-7K4M-9P2X).
 * No Gmail, password, customer account, or mobile OTP is required.
 * Estimate approvals strictly require a separate single-use cryptographic approval token.
 */
export function TrackRepair({
  initialCode = "",
  initialApprovalToken = "",
  initialKey = "",
}: {
  initialCode?: string;
  initialApprovalToken?: string;
  /** Signature from a WhatsApp / booking link: lets the customer skip typing their mobile number. */
  initialKey?: string;
}) {
  const { t, locale } = useI18n();
  const cleanedInitial = initialCode.trim().toUpperCase();
  const cleanedToken = APPROVAL_TOKEN_RE.test(initialApprovalToken.trim()) ? initialApprovalToken.trim() : "";
  const linkKey = /^[A-Za-z0-9_-]{10,64}$/.test(initialKey) ? initialKey : "";
  const hasValidInitial = !!cleanedInitial && REPAIR_ID_RE.test(cleanedInitial) && !!linkKey;
  const [repairId, setRepairId] = useState(cleanedInitial);
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [approvalToken, setApprovalToken] = useState(cleanedToken);
  const [manualToken, setManualToken] = useState("");
  const [busy, setBusy] = useState(hasValidInitial);
  const [error, setError] = useState<string | null>(null);
  const [decisionNotice, setDecisionNotice] = useState<"approved" | "rejected" | null>(null);
  const [result, setResult] = useState<PublicRepairTrackingResult | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);

  // Immediately strip sensitive approvalToken/token query parameters from the address bar and history.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("approvalToken") || url.searchParams.has("token")) {
      url.searchParams.delete("approvalToken");
      url.searchParams.delete("token");
      const nextUrl = `${url.pathname}${url.searchParams.toString() ? `?${url.searchParams.toString()}` : ""}${url.hash}`;
      window.history.replaceState(null, "", nextUrl);
    }
  }, []);

  const lookup = useCallback(
    async (idToCheck: string) => {
      const normalized = idToCheck.trim().toUpperCase();
      setError(null);
      setPhoneError(null);
      if (!REPAIR_ID_RE.test(normalized)) {
        setError(t("track.invalidRepairId"));
        return;
      }
      const digits = phone.replace(/\D/g, "");
      const useKey = !!linkKey && normalized === cleanedInitial;
      if (!useKey && digits.length < 4) {
        setPhoneError(t("track.phoneRequired"));
        return;
      }
      setBusy(true);
      try {
        const res = await runCommand<PublicRepairTrackingResult>("trackByRepairId", { repairId: normalized, ...(useKey ? { k: linkKey } : { phone: digits }) });
        if (res.ok) {
          setResult(res.data);
          setConfirmRejectId(null);
        } else {
          setResult(null);
          setError(
            res.error.code === "NOT_FOUND"
              ? t("track.notFoundWithPhone")
              : res.error.code === "RATE_LIMITED"
                ? t("errors.rateLimited")
                : res.error.code === "NOT_CONFIGURED"
                  ? t("errors.NOT_CONFIGURED")
                  : t("errors.generic"),
          );
        }
      } finally {
        setBusy(false);
      }
    },
    [t, phone, linkKey, cleanedInitial],
  );

  useEffect(() => {
    if (!hasValidInitial) return;
    let live = true;
    const controller = new AbortController();
    void runCommand<PublicRepairTrackingResult>("trackByRepairId", { repairId: cleanedInitial, k: linkKey }, null, { signal: controller.signal }).then((res) => {
      if (!live || controller.signal.aborted) return;
      if (res.ok) {
        setResult(res.data);
        setError(null);
      } else {
        setResult(null);
        setError(
          res.error.code === "NOT_FOUND"
            ? t("track.notFound")
            : res.error.code === "RATE_LIMITED"
              ? t("errors.rateLimited")
              : res.error.code === "NOT_CONFIGURED"
                ? t("errors.NOT_CONFIGURED")
                : t("errors.generic"),
        );
      }
      setBusy(false);
    });
    return () => {
      live = false;
      controller.abort();
    };
  }, [cleanedInitial, hasValidInitial, linkKey, t]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setDecisionNotice(null);
    void lookup(repairId);
  };

  const applyManualToken = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = manualToken.trim();
    if (!APPROVAL_TOKEN_RE.test(cleaned)) {
      setError(t("track.approvalTokenInvalid"));
      return;
    }
    setError(null);
    setApprovalToken(cleaned);
    setManualToken("");
  };

  const decide = async (estimateId: string, version: number, decision: "approve" | "reject") => {
    if (!result) return;
    if (!approvalToken || !APPROVAL_TOKEN_RE.test(approvalToken)) {
      setError(t("track.approvalTokenInvalid"));
      return;
    }
    setBusy(true);
    setError(null);
    setDecisionNotice(null);
    try {
      const res = await runCommand("decideEstimateByRepairId", {
        repairId: result.repairId,
        approvalToken,
        estimateId,
        version,
        decision,
      });
      if (res.ok) {
        setApprovalToken("");
        setDecisionNotice(decision === "approve" ? "approved" : "rejected");
        setConfirmRejectId(null);
        await lookup(result.repairId);
      } else {
        const tokenFailure =
          res.error.code === "FORBIDDEN" ||
          (res.error.code === "BUSINESS_RULE" && res.error.rule === "TOKEN_EXPIRED") ||
          (res.error.code === "CONFLICT" && res.error.rule === "TOKEN_ALREADY_USED");
        if (tokenFailure) {
          setApprovalToken("");
          setError(t("track.approvalTokenInvalid"));
        } else if (res.error.code === "CONFLICT") {
          setError(t("track.estimateChanged"));
          await lookup(result.repairId);
        } else if (res.error.code === "RATE_LIMITED") {
          setError(t("errors.rateLimited"));
        } else if (res.error.code === "NOT_CONFIGURED") {
          setError(t("errors.NOT_CONFIGURED"));
        } else {
          setError(t("errors.generic"));
        }
        setConfirmRejectId(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setResult(null);
    setError(null);
    setDecisionNotice(null);
    setConfirmRejectId(null);
  };

  const progressPct = result ? trackingProgressPercent(result.kind, result.status) : 0;
  const terminalNegative = result && ["CANCELLED", "CUSTOMER_CANCELLED", "REJECTED", "UNREPAIRABLE"].includes(result.status);
  const completedJob = result && ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED", "CUSTOMER_CANCELLED"].includes(result.status);

  return (
    <div className="space-y-6" data-testid="track-repair">
      {error ? (
        <p
          role="alert"
          className="animate-tab-enter rounded-lg border border-destructive/20 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-soft-foreground"
          data-testid="track-error"
        >
          {error}
        </p>
      ) : null}

      {decisionNotice ? (
        <p
          role="status"
          className="animate-tab-enter flex items-center gap-2 rounded-lg border border-success/25 bg-success-soft px-3.5 py-2.5 text-sm font-medium text-success-soft-foreground"
          data-testid="track-decision-success"
        >
          <CheckCircle2Icon className="size-4 shrink-0" />
          <span>{t(decisionNotice === "approved" ? "track.decisionSuccessApproved" : "track.decisionSuccessRejected")}</span>
        </p>
      ) : null}

      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-4" data-testid="track-form">
        <div className="grid grid-cols-1 gap-1.5">
          <Label htmlFor="track-repair-id">{t("track.repairId")}</Label>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto]">
            <Input
              id="track-repair-id"
              value={repairId}
              onChange={(e) => setRepairId(e.target.value.toUpperCase())}
              placeholder="RLR-0001"
              autoComplete="off"
              spellCheck={false}
              className="h-11 font-mono tracking-wider"
            />
            <Button type="submit" size="lg" className="h-11" disabled={busy} data-testid="track-submit">
              {busy ? <Loader2Icon className="size-4 animate-spin" /> : <SearchIcon className="size-4" />}
              {t("track.submit")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("track.repairIdHint")}</p>
        </div>
        {linkKey && repairId === cleanedInitial ? null : (
          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="track-phone">{t("track.phoneLabel")}</Label>
            <Input
              id="track-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, "").slice(0, 16))}
              inputMode="tel"
              autoComplete="tel"
              placeholder={t("track.phonePlaceholder")}
              className="h-11 sm:max-w-xs"
              aria-invalid={!!phoneError}
              aria-describedby="track-phone-hint"
              data-testid="track-phone"
            />
            <p id="track-phone-hint" className={phoneError ? "text-xs text-destructive" : "text-xs text-muted-foreground"} role={phoneError ? "alert" : undefined}>
              {phoneError ?? t("track.phoneHint")}
            </p>
          </div>
        )}

        <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
          <LockKeyholeIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
          <span>{t("track.privacyNote")}</span>
        </p>
      </form>

      {result ? (
        <div className="animate-tab-enter space-y-5" data-testid="track-result">
          <div className="rounded-xl border border-border bg-card p-5 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                {result.customerFirstName ? (
                  <p className="text-xs font-medium text-primary" data-testid="track-greeting">
                    {t("track.greeting", { name: result.customerFirstName })}
                  </p>
                ) : null}
                <p className="mt-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("track.repairId")}
                </p>
                <p className="mt-0.5 font-mono text-lg font-bold tracking-wider text-foreground" data-testid="track-repair-id-value">
                  {result.repairId}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <LaptopIcon className="size-4 text-primary" />
                  <span>{result.laptop || `${result.laptopBrand} ${result.laptopModel}`.trim()}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t(`categories.${result.problemCategory}` as TranslationKey)} · {t("track.referenceLabel")}{" "}
                  <span className="font-mono">{result.referenceCode}</span>
                  {result.serialNumberMasked ? (
                    <>
                      {" "}
                      · {t("track.serialMasked")}: <span className="font-mono" data-testid="track-serial-masked">{result.serialNumberMasked}</span>
                    </>
                  ) : null}
                </p>
              </div>
              {result.kind === "service" ? (
                <CustomerStatusBadge status={result.status as ServiceStatus} className="text-sm" />
              ) : (
                <BookingStatusBadge status={result.status as BookingStatus} />
              )}
            </div>

            {result.kind === "service" ? (
              <div className="mt-5">
                <CustomerStatusSteps status={result.status as ServiceStatus} />
              </div>
            ) : !terminalNegative ? (
              <div className="mt-4 space-y-1.5">
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-label={t("track.progressLabel")}
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={cn(
                      "animate-bar-grow h-2 rounded-full transition-all duration-300",
                      progressPct >= 96 ? "bg-success" : "bg-primary",
                    )}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            ) : null}

            {result.problems?.length || result.problemDescription ? (
              <div className="mt-4 rounded-lg border border-border/70 bg-muted/30 px-3.5 py-2.5 text-sm">
                <p className="text-xs font-medium text-muted-foreground">{t("track.reportedProblem")}</p>
                <p className="mt-0.5 text-foreground" data-testid="track-problem">{[result.problems?.join(", "), result.problemDescription].filter(Boolean).join(" — ")}</p>
              </div>
            ) : null}

            <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {result.bookingDate ? (
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">{t("track.bookingDate")}</dt>
                  <dd className="flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                    <CalendarIcon className="size-3.5 text-primary" />
                    {formatDate(result.bookingDate, locale)}
                  </dd>
                </div>
              ) : null}
              {result.preferredDate && result.preferredSlot ? (
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">{t("fields.appointment")}</dt>
                  <dd className="font-medium text-foreground">
                    {t("track.scheduledSlot", {
                      date: formatLongDate(`${result.preferredDate}T12:00:00+05:30`, locale),
                      slot: result.preferredSlot,
                    })}
                  </dd>
                </div>
              ) : null}
              {result.receivedAt ? (
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">{t("customerPortal.received")}</dt>
                  <dd className="flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                    <CalendarIcon className="size-3.5 text-primary" />
                    {formatDate(result.receivedAt, locale)}
                  </dd>
                </div>
              ) : null}
              {result.estimatedDeliveryAt || !completedJob ? (
                <div className="space-y-0.5" data-testid="track-eta">
                  <dt className="text-muted-foreground">{t("track.estimatedDelivery")}</dt>
                  <dd className="flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                    <CalendarClockIcon className="size-3.5 text-primary" />
                    {result.estimatedDeliveryAt
                      ? formatLongDate(result.estimatedDeliveryAt, locale)
                      : t("track.estimatedDeliveryPending")}
                  </dd>
                </div>
              ) : null}
              <div className="space-y-0.5">
                <dt className="text-muted-foreground">{t("track.lastUpdated")}</dt>
                <dd className="flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                  <ClockIcon className="size-3.5 text-primary" />
                  {formatDateTime(result.lastUpdatedAt, locale)}
                </dd>
              </div>
              {result.warrantyUntil ? (
                <div className="space-y-0.5" data-testid="track-warranty">
                  <dt className="text-muted-foreground">{t("home.values.warranty.title")}</dt>
                  <dd className="flex items-center gap-1.5 font-medium text-success tabular-nums">
                    <ShieldCheckIcon className="size-3.5" />
                    {result.warrantyDays
                      ? t("track.warrantyCoverage", {
                          days: result.warrantyDays,
                          date: formatDate(result.warrantyUntil, locale),
                        })
                      : t("customerPortal.warranty", { date: formatDate(result.warrantyUntil, locale) })}
                  </dd>
                </div>
              ) : null}
            </dl>

            {result.readyForCollection ? (
              <p className="mt-4 flex items-center gap-2 rounded-lg border border-success/20 bg-success-soft px-3.5 py-2.5 text-sm font-medium text-success-soft-foreground">
                <CheckCircle2Icon className="size-4 shrink-0" /> {t("track.ready")}
              </p>
            ) : null}
          </div>

          {result.estimates.map((e) => (
            <div
              key={e.id}
              className={cn(
                "rounded-xl border bg-card p-5 shadow-card",
                e.awaitingDecision ? "border-primary/60 ring-2 ring-primary/15" : "border-border",
              )}
              data-testid="track-estimate"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  {t("track.estimate")} {e.code} · v{e.version}
                </p>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {t(`status.estimate.${e.status}` as TranslationKey)} · {t("estimate.validUntil")}{" "}
                  {formatDate(`${e.validUntil}T12:00:00+05:30`, locale)}
                </span>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {e.lines.map((l, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td className="py-1.5 pr-3">
                          {l.description} <span className="text-xs text-muted-foreground">× {l.quantity}</span>
                        </td>
                        <td className="py-1.5 text-right whitespace-nowrap tabular-nums">
                          <Money paise={l.quantity * l.unitPricePaise} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="mt-3 space-y-1.5 rounded-lg bg-muted/40 p-3 text-sm">
                {e.discountPaise > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t("estimate.discount")}</dt>
                    <dd className="tabular-nums">
                      − <Money paise={e.discountPaise} />
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t("estimate.tax", { rate: e.taxRateBps / 100 })}</dt>
                  <dd className="tabular-nums">
                    <Money paise={e.taxPaise} />
                  </dd>
                </div>
                <div className="flex justify-between border-t border-border pt-1.5 font-semibold">
                  <dt>{t("estimate.total")}</dt>
                  <dd className="tabular-nums">
                    <Money paise={e.totalPaise} />
                  </dd>
                </div>
              </dl>

              {e.awaitingDecision ? (
                <div className="mt-4 space-y-3">
                  {approvalToken ? (
                    <>
                      <p className="flex items-center gap-2 rounded-lg border border-success/25 bg-success-soft/70 px-3 py-2 text-xs font-medium text-success-soft-foreground">
                        <KeyRoundIcon className="size-3.5 shrink-0" />
                        <span>{t("track.approvalTokenReady")}</span>
                      </p>
                      {confirmRejectId === e.id ? (
                        <div className="animate-tab-enter rounded-lg border border-destructive/30 bg-destructive-soft/60 p-3.5 text-sm">
                          <p className="font-medium text-foreground">{t("estimate.rejectConfirm")}</p>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={busy}
                              onClick={() => void decide(e.id, e.version, "reject")}
                              data-testid="confirm-reject-estimate"
                            >
                              {t("estimate.reject")}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => setConfirmRejectId(null)}
                            >
                              {t("common.cancel")}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <Button
                           
                            disabled={busy}
                            onClick={() => void decide(e.id, e.version, "approve")}
                            data-testid="approve-estimate"
                          >
                            {t("estimate.approve")}
                          </Button>
                          <Button
                            disabled={busy}
                            variant="outline"
                            onClick={() => setConfirmRejectId(e.id)}
                            data-testid="reject-estimate"
                          >
                            {t("estimate.reject")}
                          </Button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div
                      className="rounded-lg border border-border bg-muted/40 p-4 text-sm"
                      data-testid="approval-link-required"
                    >
                      <div className="flex items-start gap-2.5">
                        <LockKeyholeIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                        <div className="w-full space-y-2.5">
                          <p className="font-medium text-foreground">{t("track.approvalLinkRequiredTitle")}</p>
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            {t("track.approvalLinkRequiredBody")}
                          </p>
                          <form onSubmit={applyManualToken} className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-[1fr_auto]">
                            <Label htmlFor={`approval-token-${e.id}`} className="sr-only">
                              {t("track.approvalTokenPasteLabel")}
                            </Label>
                            <Input
                              id={`approval-token-${e.id}`}
                              value={manualToken}
                              onChange={(ev) => setManualToken(ev.target.value)}
                              placeholder={t("track.approvalTokenPlaceholder")}
                              autoComplete="off"
                              spellCheck={false}
                              className="h-9 font-mono text-xs"
                              data-testid="manual-approval-token"
                            />
                            <Button type="submit" size="sm" variant="outline" data-testid="apply-approval-token">
                              {t("track.approvalTokenApply")}
                            </Button>
                          </form>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ))}

          {result.timeline.length ? (
            <div className="rounded-xl border border-border bg-card p-5 shadow-card">
              <p className="mb-3 font-semibold">{t("job.tabs.timeline")}</p>
              <ol className="space-y-3 border-l border-border pl-4">
                {result.timeline.map((e, i) => (
                  <li key={i} className="relative text-sm">
                    <span
                      className={cn(
                        "absolute -left-[21px] top-1.5 size-2.5 rounded-full",
                        i === result.timeline.length - 1 ? "bg-primary ring-4 ring-primary/15" : "bg-primary",
                      )}
                    />
                    {e.toStatus ? (
                      result.kind === "service" ? (
                        <CustomerStatusBadge status={e.toStatus as ServiceStatus} />
                      ) : (
                        <BookingStatusBadge status={e.toStatus as never} />
                      )
                    ) : (
                      <span className="font-medium">{t(`timeline.types.${e.type}` as TranslationKey)}</span>
                    )}
                    {e.message ? <p className="mt-1 text-muted-foreground">{e.message}</p> : null}
                    {e.at ? <p className="text-xs text-muted-foreground tabular-nums">{formatDateTime(e.at, locale)}</p> : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={reset} data-testid="track-done">
              <RotateCcwIcon className="size-4" /> {t("track.done")}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm">
        <div className="flex items-start gap-2.5">
          <HelpCircleIcon className="mt-0.5 size-4 shrink-0 text-primary" />
          <div className="space-y-2">
            <p className="font-medium text-foreground">{t("track.lostIdTitle")}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("track.lostIdBody")}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild size="sm" variant="outline">
                <a href={telHref(BUSINESS_DEFAULTS.phones[0])}>
                  <PhoneIcon className="size-3.5" /> {prettyPhone(BUSINESS_DEFAULTS.phones[0])}
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a
                  href={waHref(
                    BUSINESS_DEFAULTS.whatsappNumber,
                    "Hello Rajesh Laptop Repairs, I misplaced my Repair ID and would like help recovering it.",
                  )}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircleIcon className="size-3.5" /> WhatsApp
                </a>
              </Button>
              <Button asChild size="sm" variant="ghost">
                <Link href="/contact">{t("site.nav.contact")}</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
