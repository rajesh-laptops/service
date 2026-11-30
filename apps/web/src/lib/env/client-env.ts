import { z } from "zod";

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
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

export const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: optional,
  NEXT_PUBLIC_FIREBASE_API_KEY: optional,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: optional,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: optional,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: optional,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: optional,
  NEXT_PUBLIC_FIREBASE_APP_ID: optional,
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: optional,
  NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY: optional,
  NEXT_PUBLIC_USE_FIREBASE_EMULATORS: booleanFlag,
  NEXT_PUBLIC_FIREBASE_EMULATOR_HOST: z.string().default("127.0.0.1"),
  NEXT_PUBLIC_ENABLE_DEMO_PREVIEW: booleanFlag,
});

export type ClientEnv = z.output<typeof clientEnvSchema>;

export function readClientEnv(source: Record<string, string | undefined>): ClientEnv {
  const parsed = clientEnvSchema.safeParse(source);
  if (!parsed.success) {
    // Invalid values fall back to safe defaults rather than crashing the UI.
    return clientEnvSchema.parse({});
  }
  return parsed.data;
}

export const clientEnv: ClientEnv = readClientEnv({
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY: process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY,
  NEXT_PUBLIC_USE_FIREBASE_EMULATORS: process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS,
  NEXT_PUBLIC_FIREBASE_EMULATOR_HOST: process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST,
  NEXT_PUBLIC_ENABLE_DEMO_PREVIEW: process.env.NEXT_PUBLIC_ENABLE_DEMO_PREVIEW,
});

/** Demo preview is always available in development; production requires explicit opt-in. */
export function isDemoPreviewEnabled(env: ClientEnv = clientEnv): boolean {
  return env.NEXT_PUBLIC_ENABLE_DEMO_PREVIEW || process.env.NODE_ENV === "development";
}
