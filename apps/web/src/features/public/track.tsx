"use client";

import type { VerifiedTrackingResult } from "@lsc/shared-types";
import { FirebaseError } from "firebase/app";
import { RecaptchaVerifier, signInWithPhoneNumber, signOut, type ConfirmationResult } from "firebase/auth";
import { CheckCircle2Icon, FileDownIcon, Loader2Icon, LockKeyholeIcon, LogOutIcon, SearchIcon, ShieldCheckIcon, SmartphoneIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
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
const PHONE_RE = /^[6-9]\d{9}$/;

const OTP_ERRORS: Record<string, TranslationKey> = {
  "auth/invalid-phone-number": "validation.invalidPhone",
  "auth/too-many-requests": "auth.errors.tooMany",
  "auth/quota-exceeded": "auth.errors.tooMany",
  "auth/invalid-verification-code": "auth.errors.invalidCode",
  "auth/code-expired": "auth.errors.codeExpired",
  "auth/captcha-check-failed": "track.errors.captcha",
  "auth/operation-not-allowed": "track.errors.phoneDisabled",
  "auth/billing-not-enabled": "track.errors.phoneDisabled",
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

type Step = "details" | "otp" | "result";

export function TrackRepair({ initialCode = "" }: { initialCode?: string }) {
  const { t, locale } = useI18n();
  const [step, setStep] = useState<Step>("details");
  const [code, setCode] = useState(initialCode);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [result, setResult] = useState<VerifiedTrackingResult | null>(null);
  const confirmation = useRef<ConfirmationResult | null>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  // Always end the verified session when leaving the page.
  useEffect(() => () => {
    verifier.current?.clear();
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

  const sendOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    const c = code.trim().toUpperCase();
    if (!CODE_RE.test(c)) return setError(t("track.invalidCode"));
    if (!PHONE_RE.test(phone)) return setError(t("validation.invalidPhone"));
    setBusy(true);
    try {
      const auth = getTrackingAuth();
      verifier.current ??= new RecaptchaVerifier(auth, "track-recaptcha", { size: "invisible" });
      confirmation.current = await signInWithPhoneNumber(auth, `+91${phone}`, verifier.current);
      setOtp("");
      setStep("otp");
      setCooldown(30);
    } catch (err) {
      verifier.current?.clear();
      verifier.current = null;
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otp) || !confirmation.current) return setError(t("auth.errors.invalidCode"));
    setBusy(true);
    try {
      await confirmation.current.confirm(otp);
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
    setOtp("");
    setPhone("");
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
        <form onSubmit={sendOtp} noValidate className="grid gap-4" data-testid="track-form">
          <div className="grid gap-1.5">
            <Label htmlFor="track-code">{t("track.serviceId")}</Label>
            <Input id="track-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="VAR-2026-000123" autoComplete="off" className="h-11 font-mono" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="track-phone">{t("track.phone")}</Label>
            <div className="flex">
              <span className="flex h-11 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">+91</span>
              <Input id="track-phone" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 10))} inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" className="h-11 rounded-l-none" />
            </div>
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : <SmartphoneIcon />} {t("track.sendOtp")}</Button>
          <p className="flex items-start gap-2 text-xs text-muted-foreground"><LockKeyholeIcon className="mt-0.5 size-3.5 shrink-0" /> {t("track.otpPrivacy")}</p>
        </form>
      ) : null}

      {step === "otp" ? (
        <form onSubmit={verify} noValidate className="grid gap-4" data-testid="track-otp-form">
          <p className="text-sm text-muted-foreground">{t("auth.codeSent", { phone: `+91 ${phone}` })}</p>
          <div className="grid gap-1.5">
            <Label htmlFor="track-otp">{t("auth.code")}</Label>
            <Input id="track-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} className="h-11 text-center font-mono text-lg tracking-[0.5em]" />
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : <ShieldCheckIcon />} {t("track.verify")}</Button>
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => { setStep("details"); setError(null); }}>{t("auth.changeNumber")}</button>
            <button type="button" className="text-primary disabled:text-muted-foreground" disabled={cooldown > 0 || busy} onClick={() => void sendOtp()}>
              {cooldown > 0 ? t("track.resendIn", { seconds: cooldown }) : t("track.resend")}
            </button>
          </div>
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
      <div id="track-recaptcha" />
    </div>
  );
}
