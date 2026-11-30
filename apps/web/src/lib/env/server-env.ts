import "server-only";
import { z } from "zod";
import { DEFAULT_WHATSAPP_API_VERSION } from "@lsc/constants";

/**
 * Server-only environment. Importing this module from a Client Component fails the build
 * (`server-only`), which guarantees secrets never reach the browser bundle.
 */
const optional = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).optional(),

  // Firebase Admin SDK. Either a full JSON service account (base64 or raw JSON),
  // the three individual fields, or Application Default Credentials (on GCP).
  FIREBASE_SERVICE_ACCOUNT_JSON: optional,
  FIREBASE_ADMIN_PROJECT_ID: optional,
  FIREBASE_ADMIN_CLIENT_EMAIL: optional,
  FIREBASE_ADMIN_PRIVATE_KEY: optional,
  FIREBASE_STORAGE_BUCKET: optional,
  GOOGLE_CLOUD_PROJECT: optional,

  // Emulators (set automatically by `firebase emulators:exec`).
  FIRESTORE_EMULATOR_HOST: optional,
  FIREBASE_AUTH_EMULATOR_HOST: optional,
  FIREBASE_STORAGE_EMULATOR_HOST: optional,

  // WhatsApp Cloud API — secrets live ONLY on the server.
  WHATSAPP_PHONE_NUMBER_ID: optional,
  WHATSAPP_BUSINESS_ACCOUNT_ID: optional,
  WHATSAPP_API_VERSION: z.string().default(DEFAULT_WHATSAPP_API_VERSION),
  WHATSAPP_ACCESS_TOKEN: optional,
  WHATSAPP_APP_SECRET: optional,
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: optional,
});

export type ServerEnv = z.output<typeof serverEnvSchema>;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const parsed = serverEnvSchema.safeParse(source);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server environment configuration: ${fields}`);
  }
  return parsed.data;
}

let cached: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}

/** For tests only. */
export function resetServerEnvCache(): void {
  cached = null;
}
