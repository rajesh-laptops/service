"use client";

import { SUPPORTED_LOCALES } from "@lsc/constants";
import * as S from "@lsc/validation";
import { AlertTriangleIcon, CheckCircle2Icon, LaptopIcon, Loader2Icon, LockIcon, RefreshCwIcon, ShieldCheckIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SchemaForm } from "@/components/app/schema-form";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { runCommand } from "@/lib/api/client";
import { notifyApiError } from "@/lib/feedback/notify";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";

export interface BootstrapStatus {
  hasAdmin: boolean;
  onboardingCompleted: boolean;
}

interface SetupScreenProps {
  initialStatus?: BootstrapStatus | null;
  initialError?: string | null;
  initialTimedOut?: boolean;
  initialAuthNotice?: string | null;
}

const MAX_AUTO_ATTEMPTS = 3;
const ATTEMPT_TIMEOUT_MS = 8_000;
const RETRY_DELAYS_MS = [1_500, 3_000];

export function SetupScreen({
  initialStatus = null,
  initialError = null,
  initialTimedOut = false,
  initialAuthNotice = null,
}: SetupScreenProps) {
  const { t, locale } = useI18n();
  const [loading, setLoading] = useState(!initialStatus && !initialError);
  const [attempt, setAttempt] = useState(initialTimedOut ? 1 : 0);
  const [retrying, setRetrying] = useState(initialTimedOut);
  const [status, setStatus] = useState<BootstrapStatus | null>(initialStatus);
  const [loadError, setLoadError] = useState<string | null>(initialError);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completedEmail, setCompletedEmail] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const submitErrorRef = useRef<HTMLDivElement | null>(null);

  const runStatusCheckWithRetries = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setLoadError(null);
    setRetrying(false);

    for (let i = 1; i <= MAX_AUTO_ATTEMPTS; i++) {
      if (controller.signal.aborted) return;
      setAttempt(i);
      const res = await runCommand<BootstrapStatus>("getBootstrapStatus", {}, null, {
        timeoutMs: ATTEMPT_TIMEOUT_MS,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.ok) {
        setStatus(res.data);
        setLoadError(null);
        setRetrying(false);
        setLoading(false);
        return;
      }
      const isLast = i === MAX_AUTO_ATTEMPTS;
      if (isLast) {
        setLoadError(res.error.message || "__fallback__");
        setRetrying(false);
        setLoading(false);
        return;
      }
      setRetrying(true);
      const delay = RETRY_DELAYS_MS[i - 1] ?? 3_000;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, delay);
        controller.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
    }
  }, []);

  useEffect(() => {
    if (initialStatus || initialError) return;
    const timer = setTimeout(() => {
      void runStatusCheckWithRetries();
    }, 0);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [initialStatus, initialError, runStatusCheckWithRetries]);

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-10 sm:px-6">
      <div className="animate-page-enter mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="group flex items-center gap-2.5 text-foreground">
            <span className="flex size-9 items-center justify-center rounded-[10px] bg-brand-accent text-brand-accent-foreground shadow-sm transition-transform duration-150 group-hover:scale-[1.03]">
              <LaptopIcon className="size-[18px]" />
            </span>
            <span className="text-sm font-semibold tracking-tight">{BUSINESS_DEFAULTS.name}</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center" data-testid="setup-loading">
              <Loader2Icon className="size-6 animate-spin text-primary" />
              <p className="text-sm font-medium text-foreground">
                {retrying
                  ? t("setup.retrying", { attempt: Math.min(attempt + 1, MAX_AUTO_ATTEMPTS), max: MAX_AUTO_ATTEMPTS })
                  : t("setup.checking")}
              </p>
              <p className="max-w-sm text-xs text-muted-foreground">{t("setup.slowHint")}</p>
              {attempt >= 1 ? (
                <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => void runStatusCheckWithRetries()}>
                  <RefreshCwIcon className="size-3.5" />
                  {t("setup.retryNow")}
                </Button>
              ) : null}
            </div>
          ) : loadError ? (
            <div className="space-y-4 py-6 text-center" data-testid="setup-unavailable">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning">
                <LockIcon className="size-5" />
              </span>
              <h1 className="text-xl font-semibold text-foreground">{t("setup.unavailableTitle")}</h1>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">
                {loadError === "__fallback__" ? t("setup.serverUnavailable") : loadError}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => void runStatusCheckWithRetries()}>
                  <RefreshCwIcon className="size-4" />
                  {t("common.retry")}
                </Button>
                <Button asChild variant="outline">
                  <Link href="/">{t("common.backHome")}</Link>
                </Button>
                <Button asChild variant="accent">
                  <Link href="/login">{t("site.signIn")}</Link>
                </Button>
              </div>
            </div>
          ) : completedEmail ? (
            <div className="animate-tab-enter space-y-4 py-6 text-center" data-testid="setup-complete">
              <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
                <CheckCircle2Icon className="size-7" />
              </span>
              <h1 className="text-xl font-semibold text-foreground">{t("setup.successTitle")}</h1>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">
                {t("setup.successBody", { email: completedEmail })}
              </p>
              <div className="flex justify-center gap-2 pt-2">
                <Button asChild variant="accent">
                  <Link href={`/login?email=${encodeURIComponent(completedEmail)}`}>{t("site.signIn")}</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/">{t("common.backHome")}</Link>
                </Button>
              </div>
            </div>
          ) : status?.hasAdmin ? (
            <div className="space-y-4 py-6 text-center" data-testid="setup-locked">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                <ShieldCheckIcon className="size-6" />
              </span>
              <h1 className="text-xl font-semibold text-foreground">{t("setup.alreadyInitializedTitle")}</h1>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">{t("setup.alreadyInitializedBody")}</p>
              <div className="flex justify-center gap-2 pt-2">
                <Button asChild variant="accent">
                  <Link href="/login">{t("site.signIn")}</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/">{t("common.backHome")}</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-6" data-testid="setup-form-wrap">
              <div className="space-y-1.5 border-b border-border pb-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-accent">{t("setup.eyebrow")}</p>
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">{t("setup.title")}</h1>
                <p className="text-sm text-muted-foreground">{t("setup.description")}</p>
              </div>

              {initialAuthNotice ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning-soft p-3.5 text-sm text-warning-soft-foreground"
                  data-testid="setup-auth-notice"
                >
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                  <p>{initialAuthNotice}</p>
                </div>
              ) : null}

              {submitError ? (
                <div
                  ref={submitErrorRef}
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive-soft p-3.5 text-sm text-destructive-soft-foreground"
                  data-testid="setup-submit-error"
                >
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                  <p>{submitError}</p>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/40 p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-muted-foreground">{t("setup.timezoneLabel")}</span>
                  <p className="font-semibold text-foreground">Asia/Kolkata (IST)</p>
                </div>
                <div>
                  <span className="text-muted-foreground">{t("setup.currencyLabel")}</span>
                  <p className="font-semibold text-foreground">INR (₹)</p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="text-muted-foreground">{t("setup.hoursLabel")}</span>
                  <p className="font-semibold text-foreground">Mon–Sun, 9 AM–9 PM</p>
                </div>
              </div>

              <SchemaForm
                testId="setup-form"
                columns={2}
                schema={S.bootstrapAdminSchema}
                submitLabel={t("setup.submit")}
                initial={{
                  email: "rajeshlaptoprepairs@gmail.com",
                  businessName: BUSINESS_DEFAULTS.name,
                  businessEmail: "rajeshlaptoprepairs@gmail.com",
                  businessPhone: BUSINESS_DEFAULTS.phones[0],
                  address: BUSINESS_DEFAULTS.streetAddress,
                  city: BUSINESS_DEFAULTS.city,
                  state: BUSINESS_DEFAULTS.state,
                  pincode: BUSINESS_DEFAULTS.pincode,
                  defaultLocale: locale,
                }}
                onSubmit={async (input) => {
                  setSubmitError(null);
                  const res = await runCommand<{ uid: string; email: string }>("bootstrapInitialAdmin", input, null, {
                    timeoutMs: 20_000,
                  });
                  if (res.ok) {
                    setCompletedEmail(res.data.email);
                    if (typeof window !== "undefined") {
                      window.scrollTo?.({ top: 0, behavior: "smooth" });
                    }
                    return undefined;
                  }
                  setSubmitError(res.error.message || t("errors.INTERNAL"));
                  notifyApiError(t, res.error);
                  if (!res.error.fieldErrors || !Object.keys(res.error.fieldErrors).length) {
                    window.requestAnimationFrame(() => {
                      submitErrorRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
                    });
                  }
                  return res.error.fieldErrors;
                }}
                fields={[
                  { name: "displayName", label: t("setup.adminName"), type: "text", required: true },
                  { name: "email", label: t("setup.adminEmail"), type: "email", required: true },
                  { name: "password", label: t("auth.password"), type: "password", required: true, description: t("auth.passwordRules") },
                  { name: "confirmPassword", label: t("auth.confirmPassword"), type: "password", required: true },
                  { name: "businessName", label: t("settings.businessName"), type: "text", required: true },
                  { name: "businessEmail", label: t("setup.businessEmail"), type: "email", required: true },
                  { name: "businessPhone", label: t("setup.businessPhone"), type: "phone", required: true },
                  {
                    name: "defaultLocale",
                    label: t("setup.defaultLanguage"),
                    type: "select",
                    options: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })),
                  },
                  { name: "address", label: t("common.address"), type: "text", required: true, wide: true },
                  { name: "city", label: t("common.city"), type: "text", required: true },
                  { name: "state", label: t("setup.state"), type: "text", required: true },
                  { name: "pincode", label: t("setup.pincode"), type: "text", required: true },
                ]}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
