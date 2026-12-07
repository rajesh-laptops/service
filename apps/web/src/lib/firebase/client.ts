/**
 * Firebase Web SDK — lazy singletons. Only hooks/repositories import this; visual components
 * never talk to Firebase directly. Never import firebase-admin or server secrets here.
 */
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from "firebase/app-check";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { clientEnv } from "@/lib/env/client-env";
import { AppError } from "@/lib/errors";
import { createLogger } from "@/lib/logging";
import { getFirebaseClientConfig } from "./config";
import { connectAuthToEmulator, connectFirestoreToEmulator, shouldUseEmulators } from "./emulator";

const log = createLogger("firebase");
let appCheck: AppCheck | null = null;
let analyticsStarted = false;

export function getFirebaseApp(): FirebaseApp {
  if (getApps().length) return getApp();
  const config = getFirebaseClientConfig();
  if (!config.configured) throw new AppError("NOT_CONFIGURED", `Firebase is not configured. Missing: ${config.missing.join(", ")}`);
  const app = initializeApp(config.options);
  initAppCheck(app);
  void initAnalytics(app);
  return app;
}

/** App Check is enabled automatically when a reCAPTCHA Enterprise site key is configured. */
function initAppCheck(app: FirebaseApp): void {
  if (appCheck || typeof window === "undefined") return;
  const siteKey = clientEnv.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY;
  if (!siteKey) return;
  if (clientEnv.NEXT_PUBLIC_APP_ENV !== "production") (globalThis as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  try {
    appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true });
  } catch (error) {
    log.warn("appCheck.init_failed", { error });
  }
}

/** Google Analytics only in production browsers that support it, never against emulators. */
async function initAnalytics(app: FirebaseApp): Promise<void> {
  if (analyticsStarted || typeof window === "undefined" || shouldUseEmulators() || !clientEnv.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || process.env.NODE_ENV !== "production") return;
  analyticsStarted = true;
  try {
    const { getAnalytics, isSupported } = await import("firebase/analytics");
    if (await isSupported()) getAnalytics(app);
  } catch (error) {
    log.warn("analytics.init_failed", { error });
  }
}

export function getFirebaseAuth(): Auth {
  const auth = getAuth(getFirebaseApp());
  if (shouldUseEmulators()) connectAuthToEmulator(auth);
  return auth;
}

export function getFirestoreDb(): Firestore {
  const db = getFirestore(getFirebaseApp());
  if (shouldUseEmulators()) connectFirestoreToEmulator(db);
  return db;
}

/** The signed-in user's ID token once Firebase Auth has restored the session (null when signed out). */
export async function currentIdToken(force = false): Promise<string | null> {
  try {
    const auth = getFirebaseAuth();
    await auth.authStateReady();
    return auth.currentUser ? await auth.currentUser.getIdToken(force) : null;
  } catch {
    return null;
  }
}
