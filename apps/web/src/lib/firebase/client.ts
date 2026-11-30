/**
 * Firebase Web SDK — lazy, safe singletons.
 *
 * Rules:
 *  - Only feature repositories (src/features/* /api) import from here; visual components never do.
 *  - Nothing is initialized at import time, so pages render even when Firebase is not configured.
 *  - Never import firebase-admin or server secrets here.
 */
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from "firebase/app-check";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { clientEnv } from "@/lib/env/client-env";
import { AppError } from "@/lib/errors";
import { createLogger } from "@/lib/logging";
import { getFirebaseClientConfig } from "./config";
import {
  connectAuthToEmulator,
  connectFirestoreToEmulator,
  connectStorageToEmulator,
  shouldUseEmulators,
} from "./emulator";

const log = createLogger("firebase");
const APP_NAME = "[DEFAULT]";

let appCheck: AppCheck | null = null;

export function getFirebaseApp(): FirebaseApp {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;

  const config = getFirebaseClientConfig();
  if (!config.configured) {
    throw new AppError(
      "NOT_CONFIGURED",
      `Firebase is not configured. Missing: ${config.missing.join(", ")}`,
    );
  }
  const app = getApps().length ? getApp() : initializeApp(config.options);
  initAppCheck(app);
  return app;
}

/**
 * App Check foundation: enabled automatically when a reCAPTCHA Enterprise site key is provided.
 * In emulator/dev mode a debug token is used (register it in the Firebase console).
 */
function initAppCheck(app: FirebaseApp): void {
  if (appCheck || typeof window === "undefined") return;
  const siteKey = clientEnv.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY;
  if (!siteKey) return;
  if (clientEnv.NEXT_PUBLIC_APP_ENV !== "production") {
    (globalThis as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      true;
  }
  try {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (error) {
    log.warn("appCheck.init_failed", { error });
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

export function getFirebaseStorage(): FirebaseStorage {
  const storage = getStorage(getFirebaseApp());
  if (shouldUseEmulators()) connectStorageToEmulator(storage);
  return storage;
}
