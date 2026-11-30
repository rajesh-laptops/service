/**
 * Create the FIRST administrator account. Refuses to run once any admin exists.
 *
 *   ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='…' ADMIN_NAME='Owner' pnpm bootstrap:admin
 *
 * Requires Firebase Admin credentials in the environment (see .env.example) or the emulators
 * (FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST).
 */
import { bootstrapFirstAdmin, resolveAdminCredentials } from "@lsc/server";

const email = process.env.ADMIN_EMAIL?.trim();
const password = process.env.ADMIN_PASSWORD ?? "";
const displayName = process.env.ADMIN_NAME?.trim() || "Administrator";

const creds = resolveAdminCredentials();
if (!creds.configured) {
  console.error(`Firebase Admin is not configured: ${creds.reason}`);
  process.exit(1);
}
if (!email || !password) {
  console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD (min 10 characters, letters and numbers).");
  process.exit(1);
}
try {
  const { uid } = await bootstrapFirstAdmin({ email, password, displayName });
  console.log(`Admin created (${creds.source}): ${email} uid=${uid}`);
  process.exit(0);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
