import { applicationDefault, cert, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";
import { AppError } from "./errors";

/**
 * Firebase Admin SDK — SERVER ONLY. It bypasses security rules, so every command authorizes
 * the caller itself before touching data.
 */
const APP_NAME = "lsc-server";
export const EMULATOR_PROJECT_ID = "demo-lsc";

type Env = Record<string, string | undefined>;

export type AdminCredentialSource = "emulator" | "service-account-json" | "service-account-fields" | "application-default";

export function resolveAdminCredentials(env: Env = process.env): { configured: true; source: AdminCredentialSource; projectId?: string } | { configured: false; reason: string } {
  const targetProject = env.FIREBASE_ADMIN_PROJECT_ID || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "rajesh-laptop-service";
  const projectId = env.FIREBASE_ADMIN_PROJECT_ID || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST) return { configured: true, source: "emulator", projectId: projectId || EMULATOR_PROJECT_ID };
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) return { configured: true, source: "service-account-json", projectId };
  if (env.FIREBASE_ADMIN_CLIENT_EMAIL && env.FIREBASE_ADMIN_PRIVATE_KEY && projectId) return { configured: true, source: "service-account-fields", projectId };
  // Cloud Functions / App Hosting / Cloud Run provide Application Default Credentials.
  // Only trust implicit K_SERVICE / FUNCTION_TARGET ADC when the runtime GCP project explicitly
  // matches targetProject (prevents preview sandboxes from failing with 7 PERMISSION_DENIED).
  const runtimeProject = env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  const projectMatchesRuntime = Boolean(runtimeProject && runtimeProject === targetProject);
  if (env.GOOGLE_APPLICATION_CREDENTIALS || env.FIREBASE_CONFIG || ((env.K_SERVICE || env.FUNCTION_TARGET) && projectMatchesRuntime)) {
    return { configured: true, source: "application-default", projectId: targetProject };
  }
  return { configured: false, reason: `Firebase Admin credentials are not configured for project "${targetProject}" (set FIREBASE_SERVICE_ACCOUNT_JSON).` };
}

/**
 * Safe configuration diagnosis for health checks and setup screens. Reports variable NAMES and
 * problems only — never key material.
 */
export function diagnoseAdminConfig(env: Env = process.env): { configured: boolean; source: AdminCredentialSource | null; projectId: string | null; problems: string[] } {
  const resolved = resolveAdminCredentials(env);
  const problems: string[] = [];
  const webProject = env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || null;
  let projectId = resolved.configured ? (resolved.projectId ?? null) : null;
  if (!resolved.configured) problems.push("Set FIREBASE_SERVICE_ACCOUNT_JSON (Firebase console → Project settings → Service accounts → Generate new private key).");
  if (resolved.configured && resolved.source === "service-account-json") {
    try {
      const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON!);
      projectId = sa.projectId ?? projectId;
    } catch {
      problems.push("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON (or base64 JSON) with client_email and private_key.");
    }
  }
  if (resolved.configured && resolved.source === "service-account-fields" && !/BEGIN PRIVATE KEY/.test(env.FIREBASE_ADMIN_PRIVATE_KEY ?? "")) {
    problems.push("FIREBASE_ADMIN_PRIVATE_KEY does not look like a PEM private key.");
  }
  if (resolved.configured && resolved.source !== "emulator" && webProject && projectId && webProject !== projectId) {
    problems.push(`The service account belongs to "${projectId}" but the web app uses "${webProject}". Both must be the same Firebase project.`);
  }
  return { configured: resolved.configured && problems.length === 0, source: resolved.configured ? resolved.source : null, projectId, problems };
}

export function isAdminConfigured(env: Env = process.env): boolean {
  return resolveAdminCredentials(env).configured;
}

function parseServiceAccount(raw: string): ServiceAccount {
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const json = JSON.parse(text) as { project_id?: string; client_email?: string; private_key?: string };
  if (!json.client_email || !json.private_key) throw new AppError("NOT_CONFIGURED", "Service account JSON is missing client_email or private_key.");
  return { projectId: json.project_id, clientEmail: json.client_email, privateKey: json.private_key };
}

export function getAdminApp(env: Env = process.env): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const resolved = resolveAdminCredentials(env);
  if (!resolved.configured) throw new AppError("NOT_CONFIGURED", resolved.reason);
  const storageBucket = env.FIREBASE_STORAGE_BUCKET || env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || undefined;
  switch (resolved.source) {
    case "emulator":
      return initializeApp({ projectId: resolved.projectId, storageBucket: storageBucket ?? `${resolved.projectId}.appspot.com` }, APP_NAME);
    case "service-account-json": {
      const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON!);
      return initializeApp({ credential: cert(sa), projectId: sa.projectId ?? resolved.projectId, storageBucket }, APP_NAME);
    }
    case "service-account-fields":
      return initializeApp(
        { credential: cert({ projectId: resolved.projectId!, clientEmail: env.FIREBASE_ADMIN_CLIENT_EMAIL!, privateKey: env.FIREBASE_ADMIN_PRIVATE_KEY!.replace(/\\n/g, "\n") }), projectId: resolved.projectId, storageBucket },
        APP_NAME,
      );
    case "application-default":
      return initializeApp({ credential: applicationDefault(), projectId: resolved.projectId, storageBucket }, APP_NAME);
  }
}

/**
 * Bundlers (e.g. Next.js route chunks) can load this module more than once while firebase-admin
 * stays a single shared instance, so the configured Firestore is cached on globalThis and
 * settings() is applied exactly once per process.
 */
const DB_KEY = Symbol.for("lsc.server.firestore");
type GlobalWithDb = typeof globalThis & { [DB_KEY]?: Firestore };
export function db(): Firestore {
  const g = globalThis as GlobalWithDb;
  if (!g[DB_KEY]) {
    const instance = getFirestore(getAdminApp());
    const useRest = !process.env.FIRESTORE_EMULATOR_HOST;
    try {
      instance.settings({
        ignoreUndefinedProperties: true,
        ...(useRest ? { preferRest: true } : {}),
      });
    } catch {
      // Already configured by another copy of this module in the same process.
    }
    g[DB_KEY] = instance;
  }
  return g[DB_KEY];
}
export function adminAuth(): Auth {
  return getAuth(getAdminApp());
}
export function adminStorage(): Storage {
  return getStorage(getAdminApp());
}
