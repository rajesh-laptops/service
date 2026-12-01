"use client";

import type { BookingStatus, ServiceStatus } from "@lsc/constants";
import type { PublicRepairTrackingResult } from "@lsc/shared-types";
import {
  CalendarIcon,
  CheckCircle2Icon,
  ClockIcon,
  HelpCircleIcon,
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
import { BookingStatusBadge, ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BUSINESS_DEFAULTS, prettyPhone, telHref, waHref } from "@/config/business";
import { runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatLongDate } from "@/lib/utils/format";

const REPAIR_ID_RE = /^RLR-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/** Compact entry on the home page: validates Repair ID format and opens /track?id=... */
export function QuickTrack() {
  const { t } = useI18n();
  const router = useRouter();
  const [repairId, setRepairId] = useState("");
  const [error, setError] = useState(false);

  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_auto]"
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
          placeholder="RLR-7K4M-9P2X"
          autoComplete="off"
          spellCheck={false}
          className="h-11 font-mono tracking-wider"
          aria-invalid={error || undefined}
        />
        {error ? <p className="mt-1 text-xs text-destructive">{t("track.invalidRepairId")}</p> : null}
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
 */
export function TrackRepair({ initialCode = "" }: { initialCode?: string }) {
  const { t, locale } = useI18n();
  const cleanedInitial = initialCode.trim().toUpperCase();
  const hasValidInitial = !!cleanedInitial && REPAIR_ID_RE.test(cleanedInitial);
  const [repairId, setRepairId] = useState(cleanedInitial);
  const [busy, setBusy] = useState(hasValidInitial);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicRepairTrackingResult | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);

  const lookup = useCallback(
    async (idToCheck: string) => {
      const normalized = idToCheck.trim().toUpperCase();
      setError(null);
      if (!REPAIR_ID_RE.test(normalized)) {
        setError(t("track.invalidRepairId"));
        return;
      }
      setBusy(true);
      try {
        const res = await runCommand<PublicRepairTrackingResult>("trackByRepairId", { repairId: normalized });
        if (res.ok) {
          setResult(res.data);
          setConfirmRejectId(null);
        } else {
          setResult(null);
          setError(
            res.error.code === "NOT_FOUND"
              ? t("track.notFound")
              : res.error.code === "RATE_LIMITED"
                ? t("errors.rateLimited")
                : t("errors.generic"),
          );
        }
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  useEffect(() => {
    if (!hasValidInitial) return;
    let live = true;
    void runCommand<PublicRepairTrackingResult>("trackByRepairId", { repairId: cleanedInitial }).then((res) => {
      if (!live) return;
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
              : t("errors.generic"),
        );
      }
      setBusy(false);
    });
    return () => {
      live = false;
    };
  }, [cleanedInitial, hasValidInitial, t]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void lookup(repairId);
  };

  const decide = async (estimateId: string, version: number, decision: "approve" | "reject") => {
    if (!result) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runCommand("decideEstimateByRepairId", {
        repairId: result.repairId,
        estimateId,
        version,
        decision,
      });
      if (!res.ok) {
        setError(
          res.error.code === "CONFLICT"
            ? t("track.estimateChanged")
            : res.error.code === "RATE_LIMITED"
              ? t("errors.rateLimited")
              : t("errors.generic"),
        );
      }
      setConfirmRejectId(null);
      await lookup(result.repairId);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setResult(null);
    setError(null);
    setConfirmRejectId(null);
  };

  return (
    <div className="space-y-6" data-testid="track-repair">
      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-soft-foreground"
          data-testid="track-error"
        >
          {error}
        </p>
      ) : null}

      <form onSubmit={onSubmit} noValidate className="grid gap-4" data-testid="track-form">
        <div className="grid gap-1.5">
          <Label htmlFor="track-repair-id">{t("track.repairId")}</Label>
          <div className="grid gap-2.5 sm:grid-cols-[1fr_auto]">
            <Input
              id="track-repair-id"
              value={repairId}
              onChange={(e) => setRepairId(e.target.value.toUpperCase())}
              placeholder="RLR-7K4M-9P2X"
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

        <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
          <LockKeyholeIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
          <span>{t("track.privacyNote")}</span>
        </p>
      </form>

      {result ? (
        <div className="space-y-5" data-testid="track-result">
          <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("track.repairId")}
                </p>
                <p className="mt-0.5 font-mono text-lg font-bold tracking-wider text-foreground">
                  {result.repairId}
                </p>
                <p className="mt-1 text-sm font-medium text-foreground">{result.laptop}</p>
                <p className="text-xs text-muted-foreground">
                  {t(`categories.${result.problemCategory}` as TranslationKey)} · {t("track.referenceLabel")}{" "}
                  <span className="font-mono">{result.referenceCode}</span>
                </p>
              </div>
              {result.kind === "service" ? (
                <ServiceStatusBadge status={result.status as ServiceStatus} />
              ) : (
                <BookingStatusBadge status={result.status as BookingStatus} />
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-3.5 text-xs text-muted-foreground">
              {result.preferredDate && result.preferredSlot ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarIcon className="size-3.5 text-primary" />
                  {t("track.scheduledSlot", {
                    date: formatLongDate(`${result.preferredDate}T12:00:00+05:30`, locale),
                    slot: result.preferredSlot,
                  })}
                </span>
              ) : null}
              {result.receivedAt ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarIcon className="size-3.5 text-primary" />
                  {t("customerPortal.received")}: {formatDate(result.receivedAt, locale)}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5">
                <ClockIcon className="size-3.5 text-primary" />
                {t("track.lastUpdated")}: {formatDateTime(result.lastUpdatedAt, locale)}
              </span>
              {result.warrantyUntil ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-success">
                  <ShieldCheckIcon className="size-3.5" />
                  {t("customerPortal.warranty", { date: formatDate(result.warrantyUntil, locale) })}
                </span>
              ) : null}
            </div>

            {result.readyForCollection ? (
              <p className="mt-4 flex items-center gap-2 rounded-lg bg-success-soft px-3.5 py-2.5 text-sm font-medium text-success-soft-foreground">
                <CheckCircle2Icon className="size-4 shrink-0" /> {t("track.ready")}
              </p>
            ) : null}
          </div>

          {result.estimates.map((e) => (
            <div
              key={e.id}
              className={cn(
                "rounded-xl border bg-card p-5 shadow-xs",
                e.awaitingDecision ? "border-primary/50 ring-2 ring-primary/15" : "border-border",
              )}
              data-testid="track-estimate"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  {t("track.estimate")} {e.code} · v{e.version}
                </p>
                <span className="text-xs text-muted-foreground">
                  {t(`status.estimate.${e.status}` as TranslationKey)} · {t("estimate.validUntil")}{" "}
                  {formatDate(`${e.validUntil}T12:00:00+05:30`, locale)}
                </span>
              </div>
              <table className="mt-3 w-full text-sm">
                <tbody>
                  {e.lines.map((l, i) => (
                    <tr key={i} className="border-b border-border last:border-0">
                      <td className="py-1.5">
                        {l.description} <span className="text-xs text-muted-foreground">× {l.quantity}</span>
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        <Money paise={l.quantity * l.unitPricePaise} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="mt-2 space-y-1 text-sm">
                {e.discountPaise > 0 ? (
                  <div className="flex justify-between">
                    <dt>{t("estimate.discount")}</dt>
                    <dd className="tabular-nums">
                      − <Money paise={e.discountPaise} />
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <dt>{t("estimate.tax", { rate: e.taxRateBps / 100 })}</dt>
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
                  {confirmRejectId === e.id ? (
                    <div className="rounded-lg border border-destructive/30 bg-destructive-soft/50 p-3 text-sm">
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
                </div>
              ) : null}
            </div>
          ))}

          {result.timeline.length ? (
            <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
              <p className="mb-3 font-semibold">{t("job.tabs.timeline")}</p>
              <ol className="space-y-3 border-l border-border pl-4">
                {result.timeline.map((e, i) => (
                  <li key={i} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-primary" />
                    {e.toStatus ? (
                      result.kind === "service" ? (
                        <ServiceStatusBadge status={e.toStatus as never} />
                      ) : (
                        <BookingStatusBadge status={e.toStatus as never} />
                      )
                    ) : (
                      <span className="font-medium">{t(`timeline.types.${e.type}` as TranslationKey)}</span>
                    )}
                    {e.message ? <p className="mt-1 text-muted-foreground">{e.message}</p> : null}
                    {e.at ? <p className="text-xs text-muted-foreground">{formatDateTime(e.at, locale)}</p> : null}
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
