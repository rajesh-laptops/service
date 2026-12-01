"use client";

import { FirebaseError } from "firebase/app";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  inMemoryPersistence,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  EyeIcon,
  EyeOffIcon,
  Loader2Icon,
  LogOutIcon,
  MailCheckIcon,
  MailIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
} from "lucide-react";
import type { PublicInvitationView } from "@lsc/shared-types";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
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
      <aside className="relative hidden overflow-hidden bg-[#0b1220] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(40rem_24rem_at_100%_0%,rgba(37,99,235,0.35),transparent),radial-gradient(30rem_20rem_at_0%_100%,rgba(8,145,178,0.25),transparent)]" />
        <div className="relative"><SiteLogo inverted /></div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold tracking-tight">{t("auth.panelTitle")}</h2>
          <p className="mt-3 text-slate-300">{t("auth.panelBody")}</p>
        </div>
        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} {t("app.name")}</p>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between p-4">
          <Button asChild variant="ghost" size="sm"><Link href="/"><ArrowLeftIcon /> {t("common.backHome")}</Link></Button>
          <div className="flex items-center gap-1"><LanguageSwitcher /><ThemeSwitcher /></div>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="w-full max-w-sm">{children}</div>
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
        <form onSubmit={submit} noValidate className="mt-6 grid gap-4" data-testid="forgot-form">
          {error ? <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p> : null}
          <div className="grid gap-1.5">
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

export function InviteScreen({ token }: { token: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { status: authStatus, user, completeSignIn } = useAuth();

  const [invite, setInvite] = useState<PublicInvitationView | null>(null);
  const [loadingInvite, setLoadingInvite] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Legacy pre-created invite state
  const [legacyPassword, setLegacyPassword] = useState("");
  const [legacyConfirm, setLegacyConfirm] = useState("");

  // Phase 3 verified invitation flow state
  const [authMode, setAuthMode] = useState<"register" | "signin">("register");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ email: string; role: "staff" | "dealer" | null } | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await runCommand<PublicInvitationView>("getInvitationByToken", { token });
      if (!active) return;
      if (!res.ok) {
        setLoadError(res.error.message || t("auth.inviteInvalid"));
      } else {
        setInvite(res.data);
        if (res.data.displayName) setDisplayName(res.data.displayName);
      }
      setLoadingInvite(false);
    })();
    return () => {
      active = false;
    };
  }, [token, t]);

  const currentUserEmail = user?.email?.trim().toLowerCase() ?? null;
  const invitedEmail = invite?.email?.trim().toLowerCase() ?? null;
  const isMatchingSignedInUser = Boolean(user && invitedEmail && currentUserEmail === invitedEmail);
  const effectiveEmailVerified = Boolean(isMatchingSignedInUser && (user?.emailVerified || emailVerified));

  const submitLegacy = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (legacyPassword !== legacyConfirm) return setError(t("auth.passwordMismatch"));
    if (legacyPassword.length < 10 || !/[A-Za-z]/.test(legacyPassword) || !/\d/.test(legacyPassword)) {
      return setError(t("validation.passwordWeak"));
    }
    setBusy(true);
    const res = await runCommand<{ email: string }>("completeInvitation", { token, password: legacyPassword });
    setBusy(false);
    if (res.ok) setDone({ email: res.data.email, role: invite?.role ?? null });
    else {
      setError(
        res.error.code === "NOT_FOUND" || res.error.code === "CONFLICT"
          ? t("auth.inviteInvalid")
          : res.error.code === "BUSINESS_RULE"
            ? res.error.message || t("auth.inviteExpired")
            : res.error.code === "VALIDATION_FAILED"
              ? t("validation.passwordWeak")
              : t("errors.generic"),
      );
    }
  };

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!invitedEmail) return;
    setError(null);
    if (password !== confirm) return setError(t("auth.passwordMismatch"));
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return setError(t("validation.passwordWeak"));
    }
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      const cred = await createUserWithEmailAndPassword(auth, invitedEmail, password);
      await sendEmailVerification(cred.user);
      setVerificationSent(true);
      setEmailVerified(cred.user.emailVerified);
    } catch (err) {
      if (err instanceof FirebaseError && err.code === "auth/email-already-in-use") {
        // Never overwrite an existing user's password — guide them to sign in safely.
        setAuthMode("signin");
        setPassword("");
        setConfirm("");
        setError(
          `An account already exists for ${invitedEmail}. Please sign in with your existing password (or use Forgot Password) to verify ownership and accept this invitation.`,
        );
      } else if (err instanceof FirebaseError) {
        setError(t(AUTH_ERRORS[err.code] ?? "errors.generic"));
      } else {
        setError(t("errors.generic"));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignInExisting = async (e: FormEvent) => {
    e.preventDefault();
    if (!invitedEmail) return;
    setError(null);
    if (!password) return setError(t("validation.required"));
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      const cred = await signInWithEmailAndPassword(auth, invitedEmail, password);
      await cred.user.reload();
      setEmailVerified(cred.user.emailVerified);
    } catch (err) {
      if (err instanceof FirebaseError) setError(t(AUTH_ERRORS[err.code] ?? "errors.generic"));
      else setError(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!invitedEmail) return;
    setError(null);
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ login_hint: invitedEmail });
      const cred = await signInWithPopup(auth, provider);
      const signedEmail = cred.user.email?.trim().toLowerCase() ?? "";
      if (signedEmail !== invitedEmail) {
        await signOut(auth).catch(() => undefined);
        setError(`You signed in as ${signedEmail || "another account"}, but this invitation is bound to ${invitedEmail}.`);
        return;
      }
      await cred.user.reload();
      setEmailVerified(cred.user.emailVerified);
    } catch (err) {
      if (err instanceof FirebaseError) {
        if (err.code !== "auth/popup-closed-by-user") setError(t(AUTH_ERRORS[err.code] ?? "errors.generic"));
      } else {
        setError(t("errors.generic"));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendVerification = async () => {
    const u = getFirebaseAuth().currentUser;
    if (!u) return;
    setError(null);
    setBusy(true);
    try {
      await sendEmailVerification(u);
      setVerificationSent(true);
    } catch (err) {
      if (err instanceof FirebaseError) setError(t(AUTH_ERRORS[err.code] ?? "errors.generic"));
      else setError(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    const u = getFirebaseAuth().currentUser;
    if (!u) return;
    setError(null);
    setBusy(true);
    try {
      await u.reload();
      await u.getIdToken(true);
      setEmailVerified(u.emailVerified);
      if (!u.emailVerified) {
        setError("Your email is not verified yet. Please click the verification link in your inbox, then try again.");
      }
    } catch {
      setError(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      await fetch("/api/auth/session", { method: "DELETE" }).catch(() => undefined);
      await signOut(getFirebaseAuth());
      setEmailVerified(false);
      setVerificationSent(false);
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvitation = async (e: FormEvent) => {
    e.preventDefault();
    const u = getFirebaseAuth().currentUser;
    if (!u) return;
    setError(null);
    setBusy(true);
    try {
      await u.reload();
      const freshIdToken = await u.getIdToken(true);
      const res = await runCommand<{ uid: string; role: "staff" | "dealer"; email: string }>(
        "acceptInvitation",
        { token, ...(displayName.trim().length >= 2 ? { displayName: displayName.trim() } : {}) },
        freshIdToken,
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      // Refresh token so new role claims are active, then mint server session cookie.
      try {
        await u.getIdToken(true);
        const profile = await completeSignIn({ remember: true });
        router.replace(PORTAL_HOME[profile.role]);
        router.refresh();
        return;
      } catch {
        setDone({ email: res.data.email, role: res.data.role });
      }
    } finally {
      setBusy(false);
    }
  };

  if (authStatus === "not_configured") {
    return (
      <AuthFrame>
        <h1 className="mb-4 text-2xl font-semibold tracking-tight">{t("auth.inviteTitle")}</h1>
        <ConfigMissing />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
      <h1 className="text-2xl font-semibold tracking-tight">{t("auth.inviteTitle")}</h1>

      {loadingInvite ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground" data-testid="invite-loading">
          <Loader2Icon className="size-4 animate-spin" /> Verifying your invitation link…
        </div>
      ) : loadError || !invite || invite.status === "invalid" ? (
        <div className="mt-6 space-y-4" data-testid="invite-invalid">
          <div role="alert" className="flex gap-2.5 rounded-lg bg-destructive-soft p-3.5 text-sm text-destructive-soft-foreground">
            <AlertTriangleIcon className="mt-0.5 size-5 shrink-0" />
            <p>{loadError || t("auth.inviteInvalid")}</p>
          </div>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">{t("auth.backToLogin")}</Link>
          </Button>
        </div>
      ) : done ? (
        <div className="mt-6 space-y-4" data-testid="invite-done">
          <p className="flex gap-2 rounded-md bg-success-soft px-3 py-3 text-sm text-success-soft-foreground">
            <CheckCircle2Icon className="size-5 shrink-0" />
            {t("auth.inviteDone", { email: done.email })}
          </p>
          <Button
            className="w-full"
            size="lg"
            onClick={() => router.push(done.role ? PORTAL_HOME[done.role] : "/login")}
          >
            {done.role ? t("auth.openDashboard") : t("auth.signIn")}
          </Button>
        </div>
      ) : invite.status === "accepted" ? (
        <div className="mt-6 space-y-4" data-testid="invite-accepted">
          <div className="flex gap-2.5 rounded-lg bg-success-soft p-3.5 text-sm text-success-soft-foreground">
            <CheckCircle2Icon className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="font-medium">This invitation has already been accepted.</p>
              <p className="mt-1 text-xs">Sign in with {invite.email} to access your portal.</p>
            </div>
          </div>
          <Button asChild className="w-full" size="lg">
            <Link href={`/login?email=${encodeURIComponent(invite.email ?? "")}`}>{t("auth.signIn")}</Link>
          </Button>
        </div>
      ) : invite.status === "expired" || invite.status === "revoked" ? (
        <div className="mt-6 space-y-4" data-testid={`invite-${invite.status}`}>
          <div role="alert" className="flex gap-2.5 rounded-lg bg-warning-soft p-3.5 text-sm text-warning-soft-foreground">
            <AlertTriangleIcon className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="font-medium">
                {invite.status === "revoked"
                  ? "This invitation has been revoked."
                  : "This invitation link has expired."}
              </p>
              <p className="mt-1 text-xs">
                Please contact the Rajesh Laptop Repairs administrator to regenerate a fresh invitation for{" "}
                <strong>{invite.email}</strong>.
              </p>
            </div>
          </div>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">{t("auth.backToLogin")}</Link>
          </Button>
        </div>
      ) : invite.isLegacyPrecreated ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">{t("auth.inviteBody")}</p>
          <form onSubmit={submitLegacy} noValidate className="mt-6 grid gap-4" data-testid="invite-form">
            {error ? (
              <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
                {error}
              </p>
            ) : null}
            <div className="grid gap-1.5">
              <Label htmlFor="pw">{t("auth.newPassword")}</Label>
              <PasswordInput id="pw" value={legacyPassword} onChange={setLegacyPassword} autoComplete="new-password" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pw2">{t("auth.confirmPassword")}</Label>
              <PasswordInput id="pw2" value={legacyConfirm} onChange={setLegacyConfirm} autoComplete="new-password" />
            </div>
            <p className="text-xs text-muted-foreground">{t("auth.passwordRules")}</p>
            <Button type="submit" size="lg" className="h-11" disabled={busy}>
              {busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.activate")}
            </Button>
          </form>
        </>
      ) : (
        <div className="mt-4 space-y-5" data-testid="invite-verified-flow">
          <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-sm">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <ShieldCheckIcon className="size-4 text-primary" />
              {invite.role === "dealer" ? "Dealer Partner Invitation" : "Staff Member Invitation"}
            </div>
            <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
              {invite.displayName ? (
                <div className="flex justify-between gap-2">
                  <dt>Name</dt>
                  <dd className="font-medium text-foreground">{invite.displayName}</dd>
                </div>
              ) : null}
              {invite.businessName ? (
                <div className="flex justify-between gap-2">
                  <dt>Business</dt>
                  <dd className="font-medium text-foreground">{invite.businessName}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <dt>Invited email</dt>
                <dd className="font-mono font-medium text-foreground">{invite.email}</dd>
              </div>
              {invite.expiresAt ? (
                <div className="flex justify-between gap-2">
                  <dt>Valid until</dt>
                  <dd>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(invite.expiresAt))}</dd>
                </div>
              ) : null}
            </dl>
          </div>

          {error ? (
            <div role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
              {error}
            </div>
          ) : null}

          {/* Signed in as wrong email */}
          {user && !isMatchingSignedInUser ? (
            <div className="space-y-3 rounded-lg border border-warning/40 bg-warning-soft p-3.5 text-sm text-warning-soft-foreground">
              <p>
                You are currently signed in as <strong>{user.email}</strong>, but this invitation is exclusively for{" "}
                <strong>{invite.email}</strong>.
              </p>
              <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={handleSwitchAccount}>
                {busy ? <Loader2Icon className="animate-spin" /> : <LogOutIcon />}
                Sign out and continue as {invite.email}
              </Button>
            </div>
          ) : !isMatchingSignedInUser ? (
            /* Step 1: Create account or sign into existing account */
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("register");
                    setError(null);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    authMode === "register" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Create account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("signin");
                    setError(null);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    authMode === "signin" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Existing account
                </button>
              </div>

              {authMode === "register" ? (
                <form onSubmit={handleCreateAccount} noValidate className="grid gap-3.5" data-testid="invite-register-form">
                  <div className="grid gap-1.5">
                    <Label htmlFor="inv-email">{t("common.email")}</Label>
                    <Input id="inv-email" type="email" readOnly value={invite.email ?? ""} className="h-11" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="inv-pw">{t("auth.newPassword")}</Label>
                    <PasswordInput id="inv-pw" value={password} onChange={setPassword} autoComplete="new-password" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="inv-pw2">{t("auth.confirmPassword")}</Label>
                    <PasswordInput id="inv-pw2" value={confirm} onChange={setConfirm} autoComplete="new-password" />
                  </div>
                  <p className="text-xs text-muted-foreground">{t("auth.passwordRules")}</p>
                  <Button type="submit" size="lg" className="h-11" disabled={busy}>
                    {busy ? <Loader2Icon className="animate-spin" /> : null} Create Account & Send Verification Email
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleSignInExisting} noValidate className="grid gap-3.5" data-testid="invite-signin-form">
                  <div className="grid gap-1.5">
                    <Label htmlFor="inv-signin-email">{t("common.email")}</Label>
                    <Input id="inv-signin-email" type="email" readOnly value={invite.email ?? ""} className="h-11" />
                  </div>
                  <div className="grid gap-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="inv-signin-pw">{t("auth.password")}</Label>
                      <Link
                        href={`/forgot-password?email=${encodeURIComponent(invite.email ?? "")}`}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        {t("auth.forgot")}
                      </Link>
                    </div>
                    <PasswordInput id="inv-signin-pw" value={password} onChange={setPassword} autoComplete="current-password" />
                  </div>
                  <Button type="submit" size="lg" className="h-11" disabled={busy}>
                    {busy ? <Loader2Icon className="animate-spin" /> : null} Sign In to Continue
                  </Button>
                </form>
              )}

              <div className="relative flex items-center py-1">
                <div className="grow border-t border-border" />
                <span className="mx-3 shrink text-xs text-muted-foreground">or</span>
                <div className="grow border-t border-border" />
              </div>

              <Button type="button" variant="outline" className="h-11 w-full" disabled={busy} onClick={handleGoogleSignIn}>
                Continue with Google ({invite.email})
              </Button>
            </div>
          ) : !effectiveEmailVerified ? (
            /* Step 2: Require verified email before accepting */
            <div className="space-y-4 rounded-lg border border-border p-4" data-testid="invite-verify-email">
              <div className="flex items-start gap-2.5">
                <MailCheckIcon className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="text-sm">
                  <p className="font-medium text-foreground">Verify your email address</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Before activating your {invite.role} account, please confirm ownership of{" "}
                    <strong className="text-foreground">{invite.email}</strong> by clicking the verification link in your
                    email inbox.
                  </p>
                </div>
              </div>
              {verificationSent ? (
                <p className="rounded-md bg-success-soft px-3 py-2 text-xs text-success-soft-foreground">
                  Verification email sent to {invite.email}. Check your inbox (and spam folder), click the link, then
                  click the button below.
                </p>
              ) : null}
              <div className="grid gap-2">
                <Button type="button" size="lg" className="h-11" disabled={busy} onClick={handleCheckVerification}>
                  {busy ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
                  I&apos;ve Verified My Email — Continue
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={handleSendVerification}>
                  <MailIcon /> {verificationSent ? "Resend verification email" : "Send verification email"}
                </Button>
              </div>
            </div>
          ) : (
            /* Step 3: Email verified -> Accept invitation atomically */
            <form onSubmit={handleAcceptInvitation} className="space-y-4" data-testid="invite-accept-form">
              <div className="flex items-center gap-2 rounded-md bg-success-soft px-3 py-2 text-xs text-success-soft-foreground">
                <CheckCircle2Icon className="size-4 shrink-0" />
                Email verified: <span className="font-mono font-medium">{invite.email}</span>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="inv-name">Your display name</Label>
                <Input
                  id="inv-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-11"
                  required
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Your role and permissions have been configured by the administrator and will be applied immediately upon
                acceptance.
              </p>
              <Button type="submit" size="lg" className="h-11 w-full" disabled={busy} data-testid="accept-invitation-btn">
                {busy ? <Loader2Icon className="animate-spin" /> : <ShieldCheckIcon />}
                Accept Invitation & Activate Account
              </Button>
            </form>
          )}
        </div>
      )}
    </AuthFrame>
  );
}
