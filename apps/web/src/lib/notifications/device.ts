"use client";

import { runCommand } from "@/lib/api/client";
import { clientEnv } from "@/lib/env/client-env";
import { getFirebaseApp } from "@/lib/firebase/client";

/**
 * Device notifications for the signed-in roles (admin, staff, dealer). Customers never reach
 * this code: they have no accounts and the public site never asks for permission.
 */

export type DeviceSupport = "ok" | "ios-install" | "unsupported";
const TOKEN_KEY = "lr-push-token";

export function deviceSupport(): DeviceSupport {
  if (typeof window === "undefined") return "unsupported";
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  // iPhone/iPad only allow web notifications for sites added to the Home Screen (iOS 16.4+).
  if (ios && !standalone) return "ios-install";
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";
  return "ok";
}

export function currentPermission(): NotificationPermission | "unsupported" {
  return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";
}

/**
 * Ask for permission. Must be called directly from a click/submit handler (browsers require a
 * user gesture). Resolves with the resulting permission; never throws.
 */
export function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (currentPermission() === "unsupported") return Promise.resolve("unsupported");
  if (Notification.permission !== "default") return Promise.resolve(Notification.permission);
  try {
    return Notification.requestPermission().catch(() => Notification.permission);
  } catch {
    // Very old Safari: callback form only.
    return new Promise((resolve) => Notification.requestPermission((p) => resolve(p)));
  }
}

let swPromise: Promise<ServiceWorkerRegistration | null> | null = null;
export function notificationWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  if (!swPromise) {
    swPromise = navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(async (reg) => {
        await navigator.serviceWorker.ready;
        return reg;
      })
      .catch(() => {
        swPromise = null;
        return null;
      });
  }
  return swPromise;
}

export function pushConfigured(): boolean {
  return !!clientEnv.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
}

/** Link this device to the account for background (closed-tab) notifications via FCM. */
export async function enablePush(): Promise<"enabled" | "not-configured" | "unsupported" | "failed"> {
  if (currentPermission() !== "granted") return "unsupported";
  const vapidKey = clientEnv.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (!vapidKey) return "not-configured";
  try {
    const reg = await notificationWorker();
    if (!reg) return "unsupported";
    const { getMessaging, getToken, isSupported } = await import("firebase/messaging");
    if (!(await isSupported())) return "unsupported";
    const token = await getToken(getMessaging(getFirebaseApp()), { vapidKey, serviceWorkerRegistration: reg });
    if (!token) return "failed";
    const res = await runCommand("registerPushToken", { token, userAgent: navigator.userAgent.slice(0, 300) });
    if (!res.ok) return "failed";
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* storage blocked */
    }
    return "enabled";
  } catch {
    return "failed";
  }
}

export function pushActiveOnThisDevice(): boolean {
  try {
    return currentPermission() === "granted" && !!localStorage.getItem(TOKEN_KEY);
  } catch {
    return false;
  }
}

/** On sign-out: stop pushes to this device for the account that is leaving. Best effort. */
export async function disablePushForSignOut(): Promise<void> {
  let token: string | null = null;
  try {
    token = localStorage.getItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage blocked */
  }
  if (!token) return;
  await runCommand("unregisterPushToken", { token }).catch(() => undefined);
  try {
    const { getMessaging, deleteToken } = await import("firebase/messaging");
    await deleteToken(getMessaging(getFirebaseApp()));
  } catch {
    /* already gone */
  }
}

/** System notification while the app is open in a background tab (when push isn't set up). */
export async function showDeviceNotification(n: { id: string; title: string; body: string; link?: string | null }): Promise<void> {
  if (currentPermission() !== "granted") return;
  const options: NotificationOptions = { body: n.body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: n.id, data: { link: n.link ?? "/" } };
  const reg = await notificationWorker();
  if (reg) {
    await reg.showNotification(n.title, options).catch(() => undefined);
    return;
  }
  try {
    const note = new Notification(n.title, options);
    note.onclick = () => {
      window.focus();
      if (n.link) window.location.assign(n.link);
    };
  } catch {
    /* some mobile browsers only allow notifications through a service worker */
  }
}
