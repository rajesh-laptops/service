import "server-only";
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";
import { getServerEnv, type ServerEnv } from "@/lib/env/server-env";
import { AppError } from "@/lib/errors";
import { EMULATOR_PROJECT_ID } from "./config";
import type { FirebaseAdminConfigResult } from "./types";

/**
 * Firebase Admin SDK — SERVER ONLY. Bypasses Security Rules, so every privileged
 * operation that uses it must authenticate and authorize the caller first.
 */
const ADMIN_APP_NAME = "lsc-admin";

function parseServiceAccountJson(raw: string): ServiceAccount {
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const json = JSON.parse(text) as {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };
  if (!json.client_email || !json.private_key) {
    throw new AppError(
      "NOT_CONFIGURED",
      "FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.",
    );
  }
  return {
    projectId: json.project_id,
    clientEmail: json.client_email,
    privateKey: json.private_key,
  };
}

export function resolveAdminConfig(env: ServerEnv = getServerEnv()): FirebaseAdminConfigResult {
  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST) {
    return {
      configured: true,
      source: "emulator",
      projectId: env.FIREBASE_ADMIN_PROJECT_ID ?? env.GOOGLE_CLOUD_PROJECT ?? EMULATOR_PROJECT_ID,
    };
  }
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return {
      configured: true,
      source: "service-account-json",
      projectId: env.FIREBASE_ADMIN_PROJECT_ID,
    };
  }
  if (
    env.FIREBASE_ADMIN_PROJECT_ID &&
    env.FIREBASE_ADMIN_CLIENT_EMAIL &&
    env.FIREBASE_ADMIN_PRIVATE_KEY
  ) {
    return {
      configured: true,
      source: "service-account-fields",
      projectId: env.FIREBASE_ADMIN_PROJECT_ID,
    };
  }
  if (env.GOOGLE_CLOUD_PROJECT) {
    return { configured: true, source: "application-default", projectId: env.GOOGLE_CLOUD_PROJECT };
  }
  return {
    configured: false,
    reason: "No Firebase Admin credentials found in the server environment.",
  };
}

export function getAdminApp(env: ServerEnv = getServerEnv()): App {
  const existing = getApps().find((a) => a.name === ADMIN_APP_NAME);
  if (existing) return existing;

  const resolved = resolveAdminConfig(env);
  if (!resolved.configured) throw new AppError("NOT_CONFIGURED", resolved.reason);

  const storageBucket = env.FIREBASE_STORAGE_BUCKET;
  switch (resolved.source) {
    case "emulator":
      return initializeApp({ projectId: resolved.projectId, storageBucket }, ADMIN_APP_NAME);
    case "service-account-json": {
      const account = parseServiceAccountJson(env.FIREBASE_SERVICE_ACCOUNT_JSON!);
      return initializeApp(
        { credential: cert(account), projectId: account.projectId, storageBucket },
        ADMIN_APP_NAME,
      );
    }
    case "service-account-fields":
      return initializeApp(
        {
          credential: cert({
            projectId: env.FIREBASE_ADMIN_PROJECT_ID!,
            clientEmail: env.FIREBASE_ADMIN_CLIENT_EMAIL!,
            // Private keys in env files usually have escaped newlines.
            privateKey: env.FIREBASE_ADMIN_PRIVATE_KEY!.replace(/\\n/g, "\n"),
          }),
          projectId: env.FIREBASE_ADMIN_PROJECT_ID,
          storageBucket,
        },
        ADMIN_APP_NAME,
      );
    case "application-default":
      return initializeApp(
        { credential: applicationDefault(), projectId: resolved.projectId, storageBucket },
        ADMIN_APP_NAME,
      );
  }
}

export function isAdminConfigured(env?: ServerEnv): boolean {
  return resolveAdminConfig(env).configured;
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}

export function getAdminStorage(): Storage {
  return getStorage(getAdminApp());
}

/** Exposed for tests: the first already-initialized default app, if any. */
export function hasDefaultApp(): boolean {
  try {
    getApp();
    return true;
  } catch {
    return false;
  }
}
