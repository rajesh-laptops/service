"use client";

import { FirebaseError } from "firebase/app";
import { RecaptchaVerifier, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPhoneNumber, signOut, type ConfirmationResult } from "firebase/auth";
import { ArrowLeftIcon, BriefcaseIcon, Loader2Icon, SmartphoneIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/auth-provider";
import { SiteLogo } from "@/features/public/site-chrome";
import { runCommand } from "@/lib/api/client";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { PORTAL_HOME } from "@/lib/session/constants";
import { cn } from "@/lib/utils";

const AUTH_ERRORS: Record<string, TranslationKey> = {
  "auth/invalid-credential": "auth.errors.invalidCredential",
  "auth/wrong-password": "auth.errors.invalidCredential",
  "auth/user-not-found": "auth.errors.invalidCredential",
  "auth/invalid-email": "validation.invalidEmail",
  "auth/too-many-requests": "auth.errors.tooMany",
  "auth/user-disabled": "auth.errors.disabled",
  "auth/invalid-phone-number": "validation.invalidPhone",
  "auth/invalid-verification-code": "auth.errors.invalidCode",
  "auth/code-expired": "auth.errors.codeExpired",
  "auth/network-request-failed": "errors.network",
  "auth/quota-exceeded": "auth.errors.tooMany",
};

function safeNext(next: string | null): string | null {
  return next && next.startsWith("/") && !next.startsWith("//") && /^\/(admin|staff|dealer|customer)(\/|$)/.test(next) ? next : null;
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

export function LoginScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const { status, profile, completeSignIn } = useAuth();
  const [mode, setMode] = useState<"customer" | "team">(params.get("as") === "team" ? "team" : "customer");
  const [error, setError] = useState<string | null>(params.get("reason") === "inactive" ? t("auth.errors.inactive") : null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const next = safeNext(params.get("next"));

  useEffect(() => () => verifier.current?.clear(), []);

  const describe = (e: unknown): string => {
    if (e instanceof FirebaseError) return t(AUTH_ERRORS[e.code] ?? "errors.generic");
    return e instanceof Error && e.message ? e.message : t("errors.generic");
  };

  async function finish() {
    try {
      const p = await completeSignIn();
      router.replace(next ?? PORTAL_HOME[p.role]);
      router.refresh();
    } catch (e) {
      await signOut(getFirebaseAuth()).catch(() => undefined);
      throw e;
    }
  }

  async function run(fn: () => Promise<void>) {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  const onEmail = (e: FormEvent) => {
    e.preventDefault();
    if (!email || !password) return setError(t("validation.required"));
    void run(async () => {
      await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
      await finish();
    });
  };

  const onReset = () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError(t("auth.enterEmailForReset"));
    void run(async () => {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim()).catch((e: unknown) => {
        // Do not reveal whether the account exists.
        if (!(e instanceof FirebaseError && e.code === "auth/user-not-found")) throw e;
      });
      setInfo(t("auth.resetSent"));
    });
  };

  const onSendCode = (e: FormEvent) => {
    e.preventDefault();
    if (!/^[6-9]\d{9}$/.test(phone)) return setError(t("validation.invalidPhone"));
    void run(async () => {
      const auth = getFirebaseAuth();
      verifier.current ??= new RecaptchaVerifier(auth, "recaptcha-container", { size: "invisible" });
      setConfirmation(await signInWithPhoneNumber(auth, `+91${phone}`, verifier.current));
      setInfo(t("auth.codeSent", { phone: `+91 ${phone}` }));
    });
  };

  const onVerify = (e: FormEvent) => {
    e.preventDefault();
    if (!confirmation || !/^\d{6}$/.test(code)) return setError(t("auth.errors.invalidCode"));
    void run(async () => {
      await confirmation.confirm(code);
      await finish();
    });
  };

  if (status === "not_configured") {
    return <AuthFrame><p className="rounded-lg bg-warning-soft p-4 text-sm text-warning-soft-foreground">{t("auth.notConfigured")}</p></AuthFrame>;
  }

  return (
    <AuthFrame>
      <h1 className="text-2xl font-semibold tracking-tight">{t("auth.title")}</h1>
      {status === "signed_in" && profile ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {t("auth.signedInAs", { name: profile.displayName })} <Link className="font-medium text-primary hover:underline" href={PORTAL_HOME[profile.role]}>{t("site.myAccount")}</Link>
        </p>
      ) : null}
      <div role="tablist" className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(["customer", "team"] as const).map((m) => (
          <button key={m} role="tab" type="button" aria-selected={mode === m} data-testid={`login-tab-${m}`} onClick={() => { setMode(m); setError(null); setInfo(null); }}
            className={cn("flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors", mode === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {m === "customer" ? <SmartphoneIcon className="size-4" /> : <BriefcaseIcon className="size-4" />}
            {t(m === "customer" ? "auth.customer" : "auth.team")}
          </button>
        ))}
      </div>

      {error ? <p role="alert" className="mt-4 rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p> : null}
      {info ? <p role="status" className="mt-4 rounded-md bg-success-soft px-3 py-2 text-sm text-success-soft-foreground">{info}</p> : null}

      {mode === "team" ? (
        <form onSubmit={onEmail} noValidate className="mt-6 grid gap-4" data-testid="login-email-form">
          <div className="grid gap-1.5"><Label htmlFor="email">{t("common.email")}</Label><Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" /></div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between"><Label htmlFor="password">{t("auth.password")}</Label><button type="button" onClick={onReset} className="text-xs font-medium text-primary hover:underline">{t("auth.forgot")}</button></div>
            <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" />
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.signIn")}</Button>
          <p className="text-xs text-muted-foreground">{t("auth.teamHint")}</p>
        </form>
      ) : !confirmation ? (
        <form onSubmit={onSendCode} noValidate className="mt-6 grid gap-4" data-testid="login-phone-form">
          <div className="grid gap-1.5">
            <Label htmlFor="phone">{t("fields.phone")}</Label>
            <div className="flex"><span className="flex h-11 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">+91</span><Input id="phone" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 10))} className="h-11 rounded-l-none" placeholder="98765 43210" /></div>
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.sendCode")}</Button>
          <p className="text-xs text-muted-foreground">{t("auth.customerHint")}</p>
        </form>
      ) : (
        <form onSubmit={onVerify} noValidate className="mt-6 grid gap-4" data-testid="login-otp-form">
          <div className="grid gap-1.5"><Label htmlFor="otp">{t("auth.code")}</Label><Input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} className="h-11 text-center font-mono text-lg tracking-[0.5em]" /></div>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.verify")}</Button>
          <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={() => { setConfirmation(null); setCode(""); setInfo(null); }}>{t("auth.changeNumber")}</button>
        </form>
      )}
      <div id="recaptcha-container" />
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
          <Button className="w-full" size="lg" onClick={() => router.push("/login?as=team")}>{t("auth.signIn")}</Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-6 grid gap-4" data-testid="invite-form">
          {error ? <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p> : null}
          <div className="grid gap-1.5"><Label htmlFor="pw">{t("auth.newPassword")}</Label><Input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" /></div>
          <div className="grid gap-1.5"><Label htmlFor="pw2">{t("auth.confirmPassword")}</Label><Input id="pw2" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-11" /></div>
          <p className="text-xs text-muted-foreground">{t("auth.passwordRules")}</p>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} {t("auth.activate")}</Button>
        </form>
      )}
    </AuthFrame>
  );
}
