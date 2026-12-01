"use client";

import { AlertTriangleIcon, LaptopIcon, Loader2Icon, LockIcon, RefreshCwIcon, ShieldCheckIcon, TerminalIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { runCommand } from "@/lib/api/client";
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

const CLI_COMMAND =
  'ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD="StrongPassword123" ADMIN_NAME="Rajesh" npm run bootstrap:admin';

export function SetupScreen({
  initialStatus = null,
  initialError = null,
  initialTimedOut = false,
  initialAuthNotice = null,
}: SetupScreenProps) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(!initialStatus && !initialError);
  const [attempt, setAttempt] = useState(initialTimedOut ? 1 : 0);
  const [retrying, setRetrying] = useState(initialTimedOut);
  const [status, setStatus] = useState<BootstrapStatus | null>(initialStatus);
  const [loadError, setLoadError] = useState<string | null>(initialError);
  const abortRef = useRef<AbortController | null>(null);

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
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 text-foreground">
            <span className="flex size-9 items-center justify-center rounded-[10px] bg-gradient-to-br from-primary to-indigo-600 text-white shadow-md shadow-primary/25">
              <LaptopIcon className="size-[18px]" />
            </span>
            <span className="text-sm font-semibold tracking-tight">{BUSINESS_DEFAULTS.name}</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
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
                <Button asChild>
                  <Link href="/login">{t("site.signIn")}</Link>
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
                <Button asChild>
                  <Link href="/login">{t("site.signIn")}</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/">{t("common.backHome")}</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-5" data-testid="setup-cli-only">
              <div className="space-y-1.5 border-b border-border pb-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">{t("setup.eyebrow")}</p>
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">{t("setup.cliOnlyTitle")}</h1>
                <p className="text-sm text-muted-foreground">{t("setup.cliOnlyBody")}</p>
              </div>

              {initialAuthNotice ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-warning-soft p-3.5 text-sm text-warning-soft-foreground"
                  data-testid="setup-auth-notice"
                >
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                  <p>{initialAuthNotice}</p>
                </div>
              ) : null}

              <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-4">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <TerminalIcon className="size-3.5 text-primary" />
                  {t("setup.cliCommandLabel")}
                </p>
                <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-100">
                  <code>{CLI_COMMAND}</code>
                </pre>
                <p className="text-xs leading-relaxed text-muted-foreground">{t("setup.cliRecoveryHint")}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button type="button" variant="outline" onClick={() => void runStatusCheckWithRetries()}>
                  <RefreshCwIcon className="size-4" />
                  {t("setup.retryNow")}
                </Button>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline">
                    <Link href="/">{t("common.backHome")}</Link>
                  </Button>
                  <Button asChild>
                    <Link href="/login">{t("site.signIn")}</Link>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
