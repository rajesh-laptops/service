"use client";

import { hardNavigate } from "@/lib/navigation/hard-navigate";
import { requestNotificationPermission } from "@/lib/notifications/device";
import { FirebaseError } from "firebase/app";
import { browserLocalPersistence, browserSessionPersistence, inMemoryPersistence, sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { ArrowLeftIcon, CheckCircle2Icon, EyeIcon, EyeOffIcon, Loader2Icon, MailIcon, ShieldAlertIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignInError, useAuth } from "@/features/auth/auth-provider";
import { SiteLogo } from "@/features/public/site-chrome";
import { runCommand } from "@/lib/api/client";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { getFirebaseClientConfig } from "@/lib/firebase/config";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { PORTAL_HOME } from "@/lib/session/constants";
import { formatDateTime } from "@/lib/utils/format";

const AUTH_ERRORS: Record<string, TranslationKey> = {
  "auth/invalid-credential": "auth.errors.invalidCredential",
  "auth/invalid-login-credentials": "auth.errors.invalidCredential",
  "auth/wrong-password": "auth.errors.invalidCredential",
  "auth/user-not-found": "auth.errors.invalidCredential",
  "auth/invalid-email": "validation.invalidEmail",
  "auth/missing-email": "validation.invalidEmail",
  "auth/too-many-requests": "auth.errors.tooMany",
  "auth/user-disabled": "auth.errors.disabled",
  "auth/network-request-failed": "errors.network",
  "auth/operation-not-allowed": "auth.errors.providerDisabled",
  "auth/unauthorized-domain": "auth.errors.unauthorizedDomain",
  "auth/invalid-api-key": "auth.errors.invalidApiKey",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "auth.errors.invalidApiKey",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function safeNext(next: string | null): string | null {
  return next && next.startsWith("/") && !next.startsWith("//") && /^\/(admin|staff|dealer)(\/|$)/.test(next) ? next : null;
}

/** Explains server-side setup problems (names only) when the session cannot be created. */
async function serverProblems(): Promise<string[]> {
  const res = await fetch("/api/health").then((r) => r.json()).catch(() => null) as { data?: { firebase?: { adminProblems?: string[] } } } | null;
  return res?.data?.firebase?.adminProblems ?? [];
}

export function AuthFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-1 min-h-dvh bg-[linear-gradient(160deg,#ffffff_0%,#f4f8ff_55%,#eaf3ff_100%)] lg:grid-cols-[1.05fr_1fr] dark:bg-none">
      <aside className="relative hidden overflow-hidden border-r border-border p-10 lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-[28rem] rounded-full bg-[radial-gradient(circle,rgba(8,117,225,0.16),transparent_65%)]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-16 size-[22rem] rounded-full bg-[radial-gradient(circle,rgba(244,119,33,0.12),transparent_65%)]" />
        <div className="relative"><SiteLogo /></div>
        <div className="relative max-w-lg">
          <div className="animate-float-soft overflow-hidden rounded-[1.5rem] border border-white/70 bg-white p-4 shadow-elevated dark:border-border">
            <picture>
              <source srcSet="/brand/logo.webp" type="image/webp" />
              <img src="/brand/logo.jpg" alt="Rajesh Laptop Repairs" width={800} height={800} className="mx-auto aspect-square w-full max-w-[260px] object-contain" />
            </picture>
          </div>
          <div className="mt-7 mb-3 h-1 w-10 rounded-full bg-primary" aria-hidden />
          <h2 className="text-3xl font-bold tracking-tight text-navy dark:text-foreground">{t("auth.panelTitle")}</h2>
          <p className="mt-2 text-muted-foreground">{t("auth.panelBody")}</p>
        </div>
        <p className="relative text-xs text-subtle-foreground">© {new Date().getFullYear()} {t("app.name")}</p>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between p-4">
          <Button asChild variant="ghost" size="sm"><Link href="/"><ArrowLeftIcon /> {t("common.backHome")}</Link></Button>
          <div className="flex items-center gap-1"><LanguageSwitcher /><ThemeSwitcher /></div>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="animate-page-enter liquid-card w-full max-w-md rounded-[1.5rem] p-6 sm:p-8">
            <div className="mb-6 lg:hidden"><SiteLogo /></div>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

function PasswordInput({ id, value, onChange, autoComplete, invalid, describedBy }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; invalid?: boolean; describedBy?: string }) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} className="h-11 pr-11" aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={t(show ? "auth.hidePassword" : "auth.showPassword")} aria-pressed={show} data-testid={`${id}-toggle`}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {show ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
      </button>
    </div>
  );
}

function ConfigMissing() {
  const { t } = useI18n();
  const config = getFirebaseClientConfig();
  return (
    <div className="space-y-3 rounded-lg bg-warning-soft p-4 text-sm text-warning-soft-foreground" data-testid="config-missing">
      <p>{t("auth.notConfigured")}</p>
      {!config.configured ? <ul className="list-disc pl-5 font-mono text-xs">{config.missing.map((k) => <li key={k}>{k}</li>)}</ul> : null}
    </div>
  );
}

export function LoginScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const { status, profile, completeSignIn } = useAuth();
  const [email, setEmail] = useState(() => params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(params.get("reason") === "inactive" ? t("auth.errors.inactive") : null);
  const [problems, setProblems] = useState<string[]>([]);
  const next = safeNext(params.get("next"));

  if (status === "not_configured") return <AuthFrame><h1 className="mb-4 text-2xl font-semibold tracking-tight">{t("auth.title")}</h1><ConfigMissing /></AuthFrame>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // Admin, staff and dealer accounts need notifications. Ask now, inside the sign-in tap,
    // because browsers only show the permission prompt in response to a user action.
    // (Customers never sign in, so they are never asked.)
    if (EMAIL_RE.test(email.trim()) && password) void requestNotificationPermission();
    const v: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) v.email = t("validation.invalidEmail");
    if (!password) v.password = t("validation.required");
    setErrors(v);
    setError(null);
    setProblems([]);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence).catch(() =>
        setPersistence(auth, browserSessionPersistence).catch(() =>
          setPersistence(auth, inMemoryPersistence).catch(() => undefined),
        ),
      );
      await signInWithEmailAndPassword(auth, email.trim(), password);
      try {
        const p = await completeSignIn({ remember });
        const safeRoleNext = next && next.startsWith(`/${p.role}`) ? next : null;
        // Full page load (not client navigation) so the work area gets its own
        // camera/microphone policy; the login page itself never allows them.
        hardNavigate(safeRoleNext ?? PORTAL_HOME[p.role]);
        router.refresh();
      } catch (err) {
        await fetch("/api/auth/session", { method: "DELETE" }).catch(() => undefined);
        await signOut(auth).catch(() => undefined);
        throw err;
      }
    } catch (err) {
      if (err instanceof FirebaseError) setError(t(AUTH_ERRORS[err.code] ?? "errors.generic"));
      else if (err instanceof SignInError) {
        if (err.code === "NOT_CONFIGURED" || err.code === "INTERNAL") {
          setError(t("auth.errors.serverNotConfigured"));
          setProblems(await serverProblems());
        } else if (err.code === "ACCOUNT_INACTIVE") setError(t("auth.errors.inactive"));
        else if (err.code === "FORBIDDEN") setError(t("auth.errors.notRegistered"));
        else setError(err.message);
      } else setError(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <h1 className="text-2xl font-semibold tracking-tight">{t("auth.title")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("auth.subtitle")}</p>
      {status === "signed_in" && profile && profile.role !== "customer" ? (
        <p className="mt-3 rounded-md bg-muted px-3 py-2 text-sm">
          {t("auth.signedInAs", { name: profile.displayName })} <Link className="font-medium text-primary hover:underline" href={PORTAL_HOME[profile.role]}>{t("auth.openDashboard")}</Link>
        </p>
      ) : null}
      {error ? (
        <div role="alert" className="mt-5 rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground" data-testid="login-error">
          <p>{error}</p>
          {problems.length ? <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-xs">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
        </div>
      ) : null}
      <form onSubmit={submit} noValidate className="mt-6 grid grid-cols-1 gap-4" data-testid="login-form">
        <div className="grid grid-cols-1 gap-1.5">
          <Label htmlFor="email">{t("common.email")}</Label>
          <Input id="email" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" aria-invalid={!!errors.email || undefined} aria-describedby={errors.email ? "email-error" : undefined} />
          {errors.email ? <p id="email-error" className="text-xs text-destructive">{errors.email}</p> : null}
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">{t("auth.password")}</Label>
            <Link href={`/forgot-password${EMAIL_RE.test(email.trim()) ? `?email=${encodeURIComponent(email.trim())}` : ""}`} className="text-xs font-medium text-primary hover:underline">{t("auth.forgot")}</Link>
          </div>
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" invalid={!!errors.password} describedBy={errors.password ? "password-error" : undefined} />
          {errors.password ? <p id="password-error" className="text-xs text-destructive">{errors.password}</p> : null}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} data-testid="remember-me" />
          {t("auth.remember")}
        </label>
        <Button type="submit" size="lg" className="h-11" disabled={busy} data-testid="login-submit">{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.signIn")}</Button>
      </form>
      <p className="mt-6 text-xs text-muted-foreground">{t("auth.teamHint")}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("auth.customerNote")} <Link href="/track" className="font-medium text-primary hover:underline">{t("site.nav.track")}</Link>
      </p>
    </AuthFrame>
  );
}

export function ForgotPasswordScreen() {
  const { t } = useI18n();
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    const value = email.trim();
    if (!EMAIL_RE.test(value)) return setError(t("validation.invalidEmail"));
    setBusy(true);
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), value);
      setSentTo(value);
    } catch (err) {
      const code = err instanceof FirebaseError ? err.code : "";
      // Never reveal whether an account exists for this address.
      if (code === "auth/user-not-found") setSentTo(value);
      else setError(t(AUTH_ERRORS[code] ?? "errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <h1 className="text-2xl font-semibold tracking-tight">{t("auth.resetTitle")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("auth.resetBody")}</p>
      {sentTo ? (
        <div className="mt-6 space-y-4" data-testid="reset-sent">
          <p className="flex gap-2 rounded-md bg-success-soft px-3 py-3 text-sm text-success-soft-foreground"><CheckCircle2Icon className="size-5 shrink-0" />{t("auth.resetSentTo", { email: sentTo })}</p>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>{t("auth.resetTip1")}</li>
            <li>{t("auth.resetTip2")}</li>
            <li>{t("auth.resetTip3")}</li>
          </ul>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void submit()} disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : <MailIcon />} {t("auth.resend")}</Button>
            <Button asChild><Link href="/login">{t("auth.backToLogin")}</Link></Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-6 grid grid-cols-1 gap-4" data-testid="forgot-form">
          {error ? <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p> : null}
          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="reset-email">{t("common.email")}</Label>
            <Input id="reset-email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.sendReset")}</Button>
          <Button asChild variant="ghost"><Link href="/login"><ArrowLeftIcon /> {t("auth.backToLogin")}</Link></Button>
        </form>
      )}
    </AuthFrame>
  );
}

interface InviteInfo {
  valid: true;
  displayName: string;
  email: string;
  role: string;
  designation: string | null;
  department: string | null;
  employeeId: string | null;
  expiresAt: string;
}

function passwordStrength(pw: string): "weak" | "fair" | "strong" {
  let score = 0;
  if (pw.length >= 10) score += 1;
  if (pw.length >= 14) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score >= 4) return "strong";
  if (score >= 2 && pw.length >= 10 && /[A-Za-z]/.test(pw) && /\d/.test(pw)) return "fair";
  return "weak";
}

function mapInviteError(code: string, message: string, t: (k: TranslationKey) => string): string {
  const lower = message.toLowerCase();
  if (code === "NOT_CONFIGURED") return t("errors.NOT_CONFIGURED");
  if (code === "FORBIDDEN" && lower.includes("revoked")) return t("auth.inviteRevoked");
  if (code === "FORBIDDEN" && lower.includes("email")) return t("auth.inviteEmailMismatch");
  if (code === "BUSINESS_RULE") return t("auth.inviteExpired");
  if (code === "NOT_FOUND" || code === "CONFLICT") return t("auth.inviteInvalid");
  if (code === "RATE_LIMITED") return t("auth.errors.tooMany");
  if (code === "VALIDATION_FAILED") return t("validation.passwordWeak");
  return t("errors.generic");
}

export function InviteScreen({ token }: { token: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [validatedToken, setValidatedToken] = useState<string | null>(null);
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const checking = validatedToken !== token;

  useEffect(() => {
    let active = true;
    void runCommand<InviteInfo>("validateInvitation", { token }).then((res) => {
      if (!active) return;
      setValidatedToken(token);
      if (res.ok) {
        setInfo(res.data);
        setCheckError(null);
        setEmail(res.data.email);
      } else {
        setInfo(null);
        setCheckError(mapInviteError(res.error.code, res.error.message, t));
      }
    });
    return () => {
      active = false;
    };
  }, [token, t]);

  const strength = password ? passwordStrength(password) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmedEmail)) return setError(t("validation.invalidEmail"));
    if (info && trimmedEmail !== info.email.toLowerCase()) return setError(t("auth.inviteEmailMismatch"));
    if (password !== confirm) return setError(t("auth.passwordMismatch"));
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return setError(t("validation.passwordWeak"));
    setBusy(true);
    const res = await runCommand<{ email: string }>("completeInvitation", { token, password, email: trimmedEmail });
    setBusy(false);
    if (res.ok) setDone(res.data.email);
    else setError(mapInviteError(res.error.code, res.error.message, t));
  };

  return (
    <AuthFrame>
      <h1 className="text-2xl font-semibold tracking-tight">{t("auth.inviteTitle")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("auth.inviteBody")}</p>
      {done ? (
        <div className="mt-6 space-y-4" data-testid="invite-done">
          <p className="flex gap-2 rounded-md bg-success-soft px-3 py-3 text-sm text-success-soft-foreground">
            <CheckCircle2Icon className="size-5 shrink-0" />
            <span>{t("auth.inviteDone", { email: done })}</span>
          </p>
          <Button className="w-full" size="lg" onClick={() => router.push(`/login?email=${encodeURIComponent(done)}`)}>
            {t("auth.signIn")}
          </Button>
        </div>
      ) : checking ? (
        <div className="mt-6 flex items-center gap-2 rounded-md border border-border bg-muted/40 px-4 py-4 text-sm text-muted-foreground" data-testid="invite-checking">
          <Loader2Icon className="size-4 animate-spin" />
          <span>{t("auth.inviteChecking")}</span>
        </div>
      ) : checkError || !info ? (
        <div className="mt-6 space-y-4" data-testid="invite-error">
          <div role="alert" className="flex gap-2 rounded-md bg-destructive-soft px-3 py-3 text-sm text-destructive-soft-foreground">
            <ShieldAlertIcon className="size-5 shrink-0" />
            <span>{checkError ?? t("auth.inviteInvalid")}</span>
          </div>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login"><ArrowLeftIcon /> {t("auth.backToLogin")}</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-6 grid grid-cols-1 gap-4" data-testid="invite-form">
          <div className="rounded-lg border border-border bg-muted/35 p-3.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-foreground">{info.displayName}</p>
              <Badge tone="outline">
                {info.designation ? t(`designations.${info.designation}` as TranslationKey) : t(`roles.${info.role}` as TranslationKey)}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {info.email}
              {info.department ? ` · ${info.department}` : ""}
              {info.employeeId ? ` · ${info.employeeId}` : ""}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {t("auth.inviteExpiresOn", { date: formatDateTime(new Date(info.expiresAt), locale) })}
            </p>
          </div>
          {error ? <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p> : null}
          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="invite-email">{t("auth.confirmEmail")}</Label>
            <Input id="invite-email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="pw">{t("auth.newPassword")}</Label>
            <PasswordInput id="pw" value={password} onChange={setPassword} autoComplete="new-password" />
            {strength ? (
              <div className="space-y-1 pt-0.5" aria-live="polite">
                <div className="grid grid-cols-3 gap-1">
                  <span className={`h-1 rounded-full ${strength === "weak" ? "bg-destructive" : strength === "fair" ? "bg-warning" : "bg-success"}`} />
                  <span className={`h-1 rounded-full ${strength === "fair" ? "bg-warning" : strength === "strong" ? "bg-success" : "bg-muted"}`} />
                  <span className={`h-1 rounded-full ${strength === "strong" ? "bg-success" : "bg-muted"}`} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("auth.strength.label")}: <span className="font-medium text-foreground">{t(`auth.strength.${strength}`)}</span>
                </p>
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="pw2">{t("auth.confirmPassword")}</Label>
            <PasswordInput id="pw2" value={confirm} onChange={setConfirm} autoComplete="new-password" />
          </div>
          <p className="text-xs text-muted-foreground">{t("auth.passwordRules")}</p>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>
            {busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.activate")}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}
