"use client";

import { BellOffIcon, BellRingIcon, Loader2Icon, SmartphoneIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useI18n } from "@/lib/i18n/provider";
import { currentPermission, deviceSupport, enablePush, requestNotificationPermission, type DeviceSupport } from "@/lib/notifications/device";

type State = NotificationPermission | "unsupported";

/**
 * Notifications are required for admin, staff and dealer accounts. Until this device allows them,
 * a banner stays at the top of every work screen with the one action that fixes it:
 * - not asked yet → "Turn on notifications" (asks the browser; needs a tap)
 * - blocked      → how to allow them in the browser, plus "Check again"
 * - iPhone/iPad  → add to Home Screen first (Apple's requirement for web notifications)
 * Work is never blocked, so a denied permission can't lock anyone out of the shop's system.
 * Once allowed, this device is linked for background pushes automatically.
 */
export function NotificationGate() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const [support, setSupport] = useState<DeviceSupport | null>(null);
  const [permission, setPermission] = useState<State>("default");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    setSupport(deviceSupport());
    setPermission(currentPermission());
  }, []);

  useEffect(() => {
    const id = window.setTimeout(refresh, 0);
    let status: PermissionStatus | null = null;
    void navigator.permissions
      ?.query({ name: "notifications" as PermissionName })
      .then((s) => {
        status = s;
        s.onchange = refresh;
      })
      .catch(() => undefined);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(id);
      if (status) status.onchange = null;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // Allowed: link this device for background pushes (once per sign-in per tab).
  useEffect(() => {
    if (!profile?.uid || permission !== "granted") return;
    const key = `lr-push-linked:${profile.uid}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* storage blocked: link anyway */
    }
    void enablePush();
  }, [profile?.uid, permission]);

  if (!support || !profile || profile.role === "customer" || permission === "granted") return null;

  const enable = () => {
    setBusy(true);
    void requestNotificationPermission().then((p) => {
      setPermission(p);
      setBusy(false);
    });
  };

  let icon = <BellRingIcon className="size-5" />;
  let title = t("pushNotify.requiredTitle");
  let body = t("pushNotify.requiredBody");
  let action: React.ReactNode = (
    <Button size="sm" onClick={enable} disabled={busy} className="press-effect shrink-0" data-testid="enable-notifications">
      {busy ? <Loader2Icon className="animate-spin" /> : <BellRingIcon />} {t("pushNotify.enable")}
    </Button>
  );
  if (support === "ios-install") {
    icon = <SmartphoneIcon className="size-5" />;
    title = t("pushNotify.iosTitle");
    body = t("pushNotify.iosBody");
    action = null;
  } else if (support === "unsupported" || permission === "unsupported") {
    icon = <BellOffIcon className="size-5" />;
    title = t("pushNotify.unsupportedTitle");
    body = t("pushNotify.unsupportedBody");
    action = null;
  } else if (permission === "denied") {
    icon = <BellOffIcon className="size-5" />;
    title = t("pushNotify.blockedTitle");
    body = t("pushNotify.blockedBody");
    action = (
      <Button size="sm" variant="outline" onClick={refresh} className="press-effect shrink-0">
        {t("pushNotify.checkAgain")}
      </Button>
    );
  }

  return (
    <div role="status" aria-live="polite" className="animate-card-enter mx-3 mt-3 flex flex-col gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm sm:mx-6 sm:flex-row sm:items-center dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100" data-testid="notification-gate">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/25 text-amber-700 dark:text-amber-300">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed opacity-85">{body}</p>
      </div>
      {action}
    </div>
  );
}
