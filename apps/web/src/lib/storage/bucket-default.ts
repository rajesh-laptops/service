import "server-only";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";

/**
 * Server code (uploads, /api/media, cron) finds the Firebase Storage bucket from env. When no
 * bucket variable was set in Vercel, fall back to the project's public web config so Firebase
 * Storage works out of the box. Any value set in the environment wins.
 */
if (!process.env.FIREBASE_STORAGE_BUCKET && !process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET) {
  process.env.FIREBASE_STORAGE_BUCKET = FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
}

export {};
