"use client";

import { FirebaseError } from "firebase/app";
import { browserLocalPersistence, browserSessionPersistence, inMemoryPersistence, sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { ArrowLeftIcon, CheckCircle2Icon, EyeIcon, EyeOffIcon, Loader2Icon, MailIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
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
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-navy p-10 text-sidebar-foreground lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(36rem_22rem_at_100%_0%,rgba(51,78,104,0.38),transparent),radial-gradient(24rem_18rem_at_0%_100%,rgba(249,115,22,0.14),transparent)]" />
        <div className="relative"><SiteLogo inverted /></div>
        <div className="relative max-w-md">
          <div className="mb-4 h-1 w-10 rounded-full bg-brand-accent" aria-hidden />
          <h2 className="text-3xl font-semibold tracking-tight">{t("auth.panelTitle")}</h2>
          <p className="mt-3 text-sidebar-muted">{t("auth.panelBody")}</p>
        </div>
        <p className="relative text-xs text-sidebar-muted/70">© {new Date().getFullYear()} {t("app.name")}</p>
      </aside>
      <main className="flex flex-col bg-background">
        <div className="flex items-center justify-between p-4">
          <Button asChild variant="ghost" size="sm"><Link href="/"><ArrowLeftIcon /> {t("common.backHome")}</Link></Button>
          <div className="flex items-center gap-1"><LanguageSwitcher /><ThemeSwitcher /></div>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="animate-page-enter w-full max-w-sm">{children}</div>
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
        router.replace(safeRoleNext ?? PORTAL_HOME[p.role]);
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
      <form onSubmit={submit} noValidate className="mt-6 grid gap-4" data-testid="login-form">
        <div className="grid gap-1.5">
          <Label htmlFor="email">{t("common.email")}</Label>
          <Input id="email" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" aria-invalid={!!errors.email || undefined} aria-describedby={errors.email ? "email-error" : undefined} />
          {errors.email ? <p id="email-error" className="text-xs text-destructive">{errors.email}</p> : null}
        </div>
        <div className="grid gap-1.5">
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
        <Button type="submit" size="lg" variant="accent" className="h-11" disabled={busy} data-testid="login-submit">{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.signIn")}</Button>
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
        <form onSubmit={submit} noValidate className="mt-6 grid gap-4" data-testid="forgot-form">
          {error ? <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p> : null}
          <div className="grid gap-1.5">
            <Label htmlFor="reset-email">{t("common.email")}</Label>
            <Input id="reset-email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
          </div>
          <Button type="submit" size="lg" variant="accent" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.sendReset")}</Button>
          <Button asChild variant="ghost"><Link href="/login"><ArrowLeftIcon /> {t("auth.backToLogin")}</Link></Button>
        </form>
      )}
    </AuthFrame>
  );
}

export function InviteScreen({ token }: { token: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) return setError(t("auth.passwordMismatch"));
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return setError(t("validation.passwordWeak"));
    setBusy(true);
    const res = await runCommand<{ email: string }>("completeInvitation", { token, password });
    setBusy(false);
    if (res.ok) setDone(res.data.email);
    else setError(res.error.code === "NOT_FOUND" || res.error.code === "CONFLICT" ? t("auth.inviteInvalid") : res.error.code === "BUSINESS_RULE" ? t("auth.inviteExpired") : res.error.code === "VALIDATION_FAILED" ? t("validation.passwordWeak") : t("errors.generic"));
  };

  return (
    <AuthFrame>
      <h1 className="text-2xl font-semibold tracking-tight">{t("auth.inviteTitle")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("auth.inviteBody")}</p>
      {done ? (
        <div className="mt-6 space-y-4" data-testid="invite-done">
          <p className="rounded-md bg-success-soft px-3 py-2 text-sm text-success-soft-foreground">{t("auth.inviteDone", { email: done })}</p>
          <Button className="w-full" size="lg" variant="accent" onClick={() => router.push("/login")}>{t("auth.signIn")}</Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-6 grid gap-4" data-testid="invite-form">
          {error ? <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p> : null}
          <div className="grid gap-1.5"><Label htmlFor="pw">{t("auth.newPassword")}</Label><Input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" /></div>
          <div className="grid gap-1.5"><Label htmlFor="pw2">{t("auth.confirmPassword")}</Label><Input id="pw2" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-11" /></div>
          <p className="text-xs text-muted-foreground">{t("auth.passwordRules")}</p>
          <Button type="submit" size="lg" variant="accent" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.activate")}</Button>
        </form>
      )}
    </AuthFrame>
  );
}
