"use client";

import { BellOffIcon, BellRingIcon, Loader2Icon, SmartphoneIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useI18n } from "@/lib/i18n/provider";
import {
  currentPermission,
  deviceSupport,
  enablePush,
  requestNotificationPermission,
  type DeviceSupport,
} from "@/lib/notifications/device";

type State = NotificationPermission | "unsupported";

const WORK_ROLES = new Set(["admin", "staff", "dealer"]);

/**
 * Mandatory work-alert notifications banner for admin, staff, and dealer accounts.
 * - Checks actual browser Notification permission & device support.
 * - Handles default, granted, denied, iOS Home Screen, and unsupported states cleanly.
 * - Registers and maintains background FCM push subscriptions once granted,
 *   retrying automatically on transient failure without re-prompting or blocking work.
 */
export function NotificationGate() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const [support, setSupport] = useState<DeviceSupport | null>(null);
  const [permission, setPermission] = useState<State>("default");
  const [busy, setBusy] = useState(false);
  const linkingRef = useRef(false);

  const isWorkRole = Boolean(profile && WORK_ROLES.has(profile.role));

  const linkPushIfNeeded = useCallback(async (uid: string) => {
    if (linkingRef.current) return;
    const key = `lr-push-linked:${uid}`;
    try {
      if (sessionStorage.getItem(key) === "1") return;
    } catch {
      /* storage unavailable */
    }
    linkingRef.current = true;
    try {
      const result = await enablePush();
      if (result === "enabled") {
        try {
          sessionStorage.setItem(key, "1");
        } catch {
          /* storage unavailable */
        }
      }
    } catch {
      /* never break dashboard or work screens */
    } finally {
      linkingRef.current = false;
    }
  }, []);

  const refresh = useCallback(() => {
    const nextSupport = deviceSupport();
    const nextPermission = currentPermission();
    setSupport(nextSupport);
    setPermission(nextPermission);
    if (profile?.uid && WORK_ROLES.has(profile.role) && nextPermission === "granted") {
      void linkPushIfNeeded(profile.uid);
    }
  }, [profile, linkPushIfNeeded]);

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
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(id);
      if (status) status.onchange = null;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    if (!profile?.uid || !isWorkRole || permission !== "granted") return;
    void linkPushIfNeeded(profile.uid);
  }, [profile?.uid, isWorkRole, permission, linkPushIfNeeded]);

  if (!support || !profile || !isWorkRole || permission === "granted") return null;

  const enable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await requestNotificationPermission();
      setPermission(next);
      if (next === "granted" && profile?.uid) {
        void linkPushIfNeeded(profile.uid);
      }
    } catch {
      setPermission(currentPermission());
    } finally {
      setBusy(false);
    }
  };

  let icon = <BellRingIcon className="size-5" aria-hidden />;
  let title = t("pushNotify.requiredTitle");
  let body = t("pushNotify.requiredBody");
  let action: React.ReactNode = (
    <Button
      size="default"
      onClick={() => void enable()}
      disabled={busy}
      className="w-full shrink-0 sm:w-auto"
      data-testid="enable-notifications"
    >
      {busy ? <Loader2Icon className="animate-spin" /> : <BellRingIcon />} {t("pushNotify.enable")}
    </Button>
  );

  if (support === "ios-install") {
    icon = <SmartphoneIcon className="size-5" aria-hidden />;
    title = t("pushNotify.iosTitle");
    body = t("pushNotify.iosBody");
    action = null;
  } else if (support === "unsupported" || permission === "unsupported") {
    icon = <BellOffIcon className="size-5" aria-hidden />;
    title = t("pushNotify.unsupportedTitle");
    body = t("pushNotify.unsupportedBody");
    action = null;
  } else if (permission === "denied") {
    icon = <BellOffIcon className="size-5" aria-hidden />;
    title = t("pushNotify.blockedTitle");
    body = t("pushNotify.blockedBody");
    action = (
      <Button
        size="default"
        variant="outline"
        onClick={refresh}
        className="w-full shrink-0 bg-card sm:w-auto"
        data-testid="recheck-notifications"
      >
        {t("pushNotify.checkAgain")}
      </Button>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-4 mt-4 flex flex-col gap-3 rounded-xl border border-amber-300/70 bg-amber-50/90 px-4 py-3.5 text-amber-950 sm:mx-6 sm:flex-row sm:items-center dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100"
      data-testid="notification-gate"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-400/20 text-amber-700 dark:text-amber-300">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed opacity-85">{body}</p>
        </div>
      </div>
      {action}
    </div>
  );
}
