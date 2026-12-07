import { z } from "zod";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";

/**
 * Public (browser-safe) environment. NEXT_PUBLIC_* values are inlined at build time,
 * so each one must be referenced literally below. Nothing here is a secret:
 * Firebase web config is designed to be public and protected by Security Rules + App Check.
 */
const optional = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const booleanFlag = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .transform((v) => v === "true" || v === "1" || v === "yes");

export const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_ENV: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => (v === "production" || v === "prod" ? "production" : v === "staging" ? "staging" : "development")),
  NEXT_PUBLIC_APP_URL: optional,
  NEXT_PUBLIC_FIREBASE_API_KEY: optional,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: optional,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: optional,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: optional,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: optional,
  NEXT_PUBLIC_FIREBASE_APP_ID: optional,
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: optional,
  NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY: optional,
  /** Web Push certificate key pair (Firebase console → Project settings → Cloud Messaging). */
  NEXT_PUBLIC_FIREBASE_VAPID_KEY: optional,
  NEXT_PUBLIC_USE_FIREBASE_EMULATORS: booleanFlag,
  NEXT_PUBLIC_FIREBASE_EMULATOR_HOST: z.string().trim().optional().transform((v) => v || "127.0.0.1"),
});

export type ClientEnv = z.output<typeof clientEnvSchema>;

/**
 * Each variable is parsed on its own. (Previously one malformed value, e.g. NEXT_PUBLIC_APP_ENV=prod,
 * made the whole object fall back to defaults and silently dropped every Firebase key.)
 */
export function readClientEnv(source: Record<string, string | undefined>): ClientEnv {
  const shape = clientEnvSchema.shape;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(shape) as (keyof typeof shape)[]) {
    const field = shape[key] as z.ZodType;
    const parsed = field.safeParse(source[key]);
    out[key] = parsed.success ? parsed.data : field.safeParse(undefined).data;
  }
  return out as ClientEnv;
}

const usingEmulators = /^(true|1|yes)$/i.test(process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS ?? "");

/**
 * The value from the environment if set, otherwise the committed public web config of the
 * rajesh-laptop-service project (src/config/firebase-web.ts). Emulator builds keep their own values.
 */
function firebaseValue(value: string | undefined, key: keyof typeof FIREBASE_WEB_DEFAULTS): string | undefined {
  const cleaned = value?.trim();
  if (cleaned && cleaned !== "undefined" && cleaned !== "null") return cleaned;
  return usingEmulators ? value : FIREBASE_WEB_DEFAULTS[key];
}

export const clientEnv: ClientEnv = readClientEnv({
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_FIREBASE_API_KEY: firebaseValue(process.env.NEXT_PUBLIC_FIREBASE_API_KEY, "NEXT_PUBLIC_FIREBASE_API_KEY"),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: firebaseValue(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: firebaseValue(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, "NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: firebaseValue(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET, "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"),
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: firebaseValue(process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID, "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"),
  NEXT_PUBLIC_FIREBASE_APP_ID: firebaseValue(process.env.NEXT_PUBLIC_FIREBASE_APP_ID, "NEXT_PUBLIC_FIREBASE_APP_ID"),
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: firebaseValue(process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID, "NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID"),
  NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY: process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY,
  NEXT_PUBLIC_FIREBASE_VAPID_KEY: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
  NEXT_PUBLIC_USE_FIREBASE_EMULATORS: process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS,
  NEXT_PUBLIC_FIREBASE_EMULATOR_HOST: process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST,
});
