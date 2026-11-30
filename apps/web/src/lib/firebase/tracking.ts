/**
 * A separate, in-memory Firebase Auth instance used only for customer repair tracking.
 * Customers verify their mobile number with an OTP; the resulting token proves phone ownership to
 * the server for this page visit only. It never becomes an account, never persists, and never
 * touches the staff/dealer sign-in state (which uses the default app).
 */
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { inMemoryPersistence, initializeAuth, getAuth, type Auth } from "firebase/auth";
import { AppError } from "@/lib/errors";
import { getFirebaseClientConfig } from "./config";
import { connectAuthToEmulator, shouldUseEmulators } from "./emulator";

const APP_NAME = "customer-tracking";

function trackingApp(): FirebaseApp {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const config = getFirebaseClientConfig();
  if (!config.configured) throw new AppError("NOT_CONFIGURED", `Firebase is not configured. Missing: ${config.missing.join(", ")}`);
  return initializeApp(config.options, APP_NAME);
}

let instance: Auth | null = null;
export function getTrackingAuth(): Auth {
  if (instance) return instance;
  const app = trackingApp();
  try {
    instance = initializeAuth(app, { persistence: inMemoryPersistence });
  } catch {
    instance = getAuth(getApp(APP_NAME));
  }
  if (shouldUseEmulators()) connectAuthToEmulator(instance);
  return instance;
}
