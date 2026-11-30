"use client";

import type { VerifiedTrackingResult } from "@lsc/shared-types";
import { FirebaseError } from "firebase/app";
import { GoogleAuthProvider, signInWithPopup, signOut } from "firebase/auth";
import { CheckCircle2Icon, FileDownIcon, Loader2Icon, LockKeyholeIcon, LogOutIcon, SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Money } from "@/components/app/money";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { runCommand } from "@/lib/api/client";
import { getTrackingAuth } from "@/lib/firebase/tracking";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/utils/format";

const CODE_RE = /^[A-Z]{1,6}-\d{4}-\d{6}$/;

const OTP_ERRORS: Record<string, TranslationKey> = {
  "auth/popup-closed-by-user": "track.errors.popupClosed",
  "auth/cancelled-popup-request": "track.errors.popupClosed",
  "auth/popup-blocked": "track.errors.popupBlocked",
  "auth/too-many-requests": "auth.errors.tooMany",
  "auth/operation-not-allowed": "track.errors.googleDisabled",
  "auth/network-request-failed": "errors.network",
  "auth/unauthorized-domain": "auth.errors.unauthorizedDomain",
};

/** Compact entry on the home page: hands the Service ID to /track, where the OTP happens. */
export function QuickTrack() {
  const { t } = useI18n();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_auto]"
      data-testid="quick-track"
      onSubmit={(e) => {
        e.preventDefault();
        const v = code.trim().toUpperCase();
        if (!CODE_RE.test(v)) return setError(true);
        router.push(`/track?id=${encodeURIComponent(v)}`);
      }}
    >
      <div>
        <Label htmlFor="quick-code" className="sr-only">{t("track.serviceId")}</Label>
        <Input id="quick-code" value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(false); }} placeholder="VAR-2026-000123" autoComplete="off" className="h-11 font-mono" aria-invalid={error || undefined} />
        {error ? <p className="mt-1 text-xs text-destructive">{t("track.invalidCode")}</p> : null}
      </div>
      <Button type="submit" size="lg" className="h-11"><SearchIcon /> {t("track.submit")}</Button>
    </form>
  );
}

type Step = "details" | "result";

export function TrackRepair({ initialCode = "" }: { initialCode?: string }) {
  const { t, locale } = useI18n();
  const [step, setStep] = useState<Step>("details");
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerifiedTrackingResult | null>(null);

  // Always end the verified session when leaving the page.
  useEffect(() => () => {
    void signOut(getTrackingAuth()).catch(() => undefined);
  }, []);

  const describe = (e: unknown) => (e instanceof FirebaseError ? t(OTP_ERRORS[e.code] ?? "errors.generic") : t("errors.generic"));

  const token = async () => {
    const user = getTrackingAuth().currentUser;
    if (!user) throw new Error("expired");
    return user.getIdToken();
  };

  const load = async () => {
    const res = await runCommand<VerifiedTrackingResult>("getVerifiedService", { serviceCode: code.trim().toUpperCase() }, await token());
    if (res.ok) {
      setResult(res.data);
      setStep("result");
      return true;
    }
    setError(res.error.code === "NOT_FOUND" ? t("track.notFound") : res.error.code === "RATE_LIMITED" ? t("errors.rateLimited") : t("errors.generic"));
    return false;
  };

  /** Customer verifies their Gmail / Google account; the server checks it matches the repair. */
  const verifyWithGoogle = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (!CODE_RE.test(code.trim().toUpperCase())) return setError(t("track.invalidCode"));
    setBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(getTrackingAuth(), provider);
      const ok = await load();
      if (!ok) await signOut(getTrackingAuth()).catch(() => undefined);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    await signOut(getTrackingAuth()).catch(() => undefined);
    setResult(null);
    setStep("details");
  };

  const decide = async (estimateId: string, version: number, decision: "approve" | "reject") => {
    if (decision === "reject" && !window.confirm(t("estimate.rejectConfirm"))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runCommand("decideEstimateVerified", { serviceCode: result!.serviceCode, estimateId, version, decision }, await token());
      if (!res.ok) setError(res.error.code === "CONFLICT" ? t("track.estimateChanged") : t("errors.generic"));
      await load();
    } catch {
      setError(t("track.sessionExpired"));
      setStep("details");
    } finally {
      setBusy(false);
    }
  };

  const downloadInvoice = async (id: string) => {
    try {
      const res = await fetch(`/api/invoices/${id}`, { headers: { Authorization: `Bearer ${await token()}` } });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setError(t("track.invoiceFailed"));
    }
  };

  return (
    <div className="space-y-5" data-testid="track-repair">
      {error ? <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground" data-testid="track-error">{error}</p> : null}

      {step === "details" ? (
        <form onSubmit={verifyWithGoogle} noValidate className="grid gap-4" data-testid="track-form">
          <div className="grid gap-1.5">
            <Label htmlFor="track-code">{t("track.serviceId")}</Label>
            <Input id="track-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="VAR-2026-000123" autoComplete="off" className="h-11 font-mono" />
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={busy} data-testid="track-google">
            {busy ? <Loader2Icon className="animate-spin" /> : (
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3Z"/><path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z"/></svg>
            )} {t("track.continueGoogle")}
          </Button>
          <p className="flex items-start gap-2 text-xs text-muted-foreground"><LockKeyholeIcon className="mt-0.5 size-3.5 shrink-0" /> {t("track.googlePrivacy")}</p>
        </form>
      ) : null}

      {step === "result" && result ? (
        <div className="space-y-5" data-testid="track-result">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-sm font-semibold">{result.serviceCode}</p>
                <p className="text-sm text-muted-foreground">{result.laptop}</p>
              </div>
              <ServiceStatusBadge status={result.status} />
            </div>
            <p className="mt-3 text-sm">{result.problem}</p>
            <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">{t("finance.charges")}</dt><dd className="font-semibold"><Money paise={result.finance.chargesTotalPaise} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">{t("finance.paid")}</dt><dd className="font-semibold"><Money paise={result.finance.netPaidPaise} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">{t("finance.balance")}</dt><dd className="font-semibold"><Money paise={result.finance.balancePaise} /></dd></div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
              {result.receivedAt ? <span>{t("customerPortal.received")}: {formatDate(result.receivedAt, locale)}</span> : null}
              <span>· {t("track.lastUpdated")}: {formatDateTime(result.lastUpdatedAt, locale)}</span>
              {result.warrantyUntil ? <span className="text-success">· {t("customerPortal.warranty", { date: formatDate(result.warrantyUntil, locale) })}</span> : null}
            </div>
            {result.readyForCollection ? <p className="mt-3 flex items-center gap-2 rounded-md bg-success-soft px-3 py-2 text-sm text-success-soft-foreground"><CheckCircle2Icon className="size-4" /> {t("track.ready")}</p> : null}
          </div>

          {result.estimates.map((e) => (
            <div key={e.id} className={cn("rounded-xl border bg-card p-5", e.awaitingDecision ? "border-primary/50 ring-2 ring-primary/15" : "border-border")} data-testid="track-estimate">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{t("track.estimate")} {e.code} · v{e.version}</p>
                <span className="text-xs text-muted-foreground">{t(`status.estimate.${e.status}` as TranslationKey)} · {t("estimate.validUntil")} {formatDate(`${e.validUntil}T12:00:00+05:30`, locale)}</span>
              </div>
              <table className="mt-3 w-full text-sm">
                <tbody>
                  {e.lines.map((l, i) => (
                    <tr key={i} className="border-b border-border last:border-0">
                      <td className="py-1.5">{l.description} <span className="text-xs text-muted-foreground">× {l.quantity}</span></td>
                      <td className="py-1.5 text-right"><Money paise={l.quantity * l.unitPricePaise} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="mt-2 space-y-1 text-sm">
                {e.discountPaise > 0 ? <div className="flex justify-between"><dt>{t("estimate.discount")}</dt><dd>− <Money paise={e.discountPaise} /></dd></div> : null}
                <div className="flex justify-between"><dt>{t("estimate.tax", { rate: e.taxRateBps / 100 })}</dt><dd><Money paise={e.taxPaise} /></dd></div>
                <div className="flex justify-between font-semibold"><dt>{t("estimate.total")}</dt><dd><Money paise={e.totalPaise} /></dd></div>
              </dl>
              {e.awaitingDecision ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={() => void decide(e.id, e.version, "approve")} data-testid="approve-estimate">{t("estimate.approve")}</Button>
                  <Button disabled={busy} variant="outline" onClick={() => void decide(e.id, e.version, "reject")} data-testid="reject-estimate">{t("estimate.reject")}</Button>
                </div>
              ) : null}
            </div>
          ))}

          {result.timeline.length ? (
            <div className="rounded-xl border border-border bg-card p-5">
              <p className="mb-3 font-semibold">{t("job.tabs.timeline")}</p>
              <ol className="space-y-3 border-l border-border pl-4">
                {result.timeline.map((e, i) => (
                  <li key={i} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-primary" />
                    {e.toStatus ? <ServiceStatusBadge status={e.toStatus} /> : <span className="font-medium">{t(`timeline.types.${e.type}` as TranslationKey)}</span>}
                    {e.message ? <p className="mt-1 text-muted-foreground">{e.message}</p> : null}
                    {e.at ? <p className="text-xs text-muted-foreground">{formatDateTime(e.at, locale)}</p> : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {result.payments.length ? (
            <div className="rounded-xl border border-border bg-card p-5">
              <p className="mb-3 font-semibold">{t("nav.items.payments")}</p>
              <ul className="space-y-2 text-sm">
                {result.payments.map((p) => (
                  <li key={p.code} className="flex justify-between gap-3"><span>{t(`payments.types.${p.type}` as TranslationKey)} · {t(`payments.methods.${p.method}` as TranslationKey)}{p.at ? ` · ${formatDate(p.at, locale)}` : ""}</span><Money paise={p.amountPaise} /></li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {result.invoice ? <Button variant="outline" onClick={() => void downloadInvoice(result.invoice!.id)}><FileDownIcon /> {t("customerPortal.invoice")} {result.invoice.code}</Button> : null}
            <Button variant="ghost" onClick={() => void finish()} data-testid="track-done"><LogOutIcon /> {t("track.done")}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
