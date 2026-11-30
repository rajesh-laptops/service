import { defineSecret, defineString } from "firebase-functions/params";

/** Region closest to the business (Mumbai). */
export const REGION = "asia-south1";

/**
 * WhatsApp secrets live in Google Secret Manager:
 *   firebase functions:secrets:set WHATSAPP_APP_SECRET
 *   firebase functions:secrets:set WHATSAPP_WEBHOOK_VERIFY_TOKEN
 *   firebase functions:secrets:set WHATSAPP_ACCESS_TOKEN   (used from Phase 4)
 */
export const WHATSAPP_APP_SECRET = defineSecret("WHATSAPP_APP_SECRET");
export const WHATSAPP_WEBHOOK_VERIFY_TOKEN = defineSecret("WHATSAPP_WEBHOOK_VERIFY_TOKEN");
export const WHATSAPP_API_VERSION = defineString("WHATSAPP_API_VERSION", { default: "v21.0" });
