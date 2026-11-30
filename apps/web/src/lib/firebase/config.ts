import { clientEnv, type ClientEnv } from "@/lib/env/client-env";
import type { FirebaseClientConfigResult } from "./types";

/** Required public variables for the Firebase Web SDK. */
export const REQUIRED_FIREBASE_CLIENT_KEYS = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
] as const satisfies readonly (keyof ClientEnv)[];

/** Project id used when running purely against the Emulator Suite (no real credentials). */
export const EMULATOR_PROJECT_ID = "demo-lsc";

/**
 * Validate and build the Firebase Web SDK options. Returns a discriminated result instead of
 * throwing so the UI can render a clear "not configured" state.
 */
export function getFirebaseClientConfig(env: ClientEnv = clientEnv): FirebaseClientConfigResult {
  if (env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS) {
    const projectId = env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? EMULATOR_PROJECT_ID;
    return {
      configured: true,
      projectId,
      options: {
        apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "emulator-api-key",
        authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? `${projectId}.firebaseapp.com`,
        projectId,
        storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? `${projectId}.appspot.com`,
        appId: env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "1:000000000000:web:emulator",
      },
    };
  }

  const missing = REQUIRED_FIREBASE_CLIENT_KEYS.filter((key) => !env[key]);
  if (missing.length > 0) return { configured: false, missing };

  return {
    configured: true,
    projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
    options: {
      apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY!,
      authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!,
      projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
      storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET!,
      messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID!,
      appId: env.NEXT_PUBLIC_FIREBASE_APP_ID!,
      ...(env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
        ? { measurementId: env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID }
        : {}),
    },
  };
}

export function isFirebaseClientConfigured(env: ClientEnv = clientEnv): boolean {
  return getFirebaseClientConfig(env).configured;
}
