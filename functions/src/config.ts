import { defineSecret, defineString } from "firebase-functions/params";

/** Region closest to the business (Mumbai). */
export const REGION = "asia-south1";

/**
 * WhatsApp Cloud API credentials live in Google Secret Manager — never in code or Firestore:
 *   firebase functions:secrets:set META_WHATSAPP_ACCESS_TOKEN
 *   firebase functions:secrets:set META_WHATSAPP_APP_SECRET
 *   firebase functions:secrets:set META_WHATSAPP_VERIFY_TOKEN
 * Non-secret identifiers are plain parameters (prompted on deploy or set in functions/.env).
 */
export const META_WHATSAPP_ACCESS_TOKEN = defineSecret("META_WHATSAPP_ACCESS_TOKEN");
export const META_WHATSAPP_APP_SECRET = defineSecret("META_WHATSAPP_APP_SECRET");
export const META_WHATSAPP_VERIFY_TOKEN = defineSecret("META_WHATSAPP_VERIFY_TOKEN");
export const META_WHATSAPP_PHONE_NUMBER_ID = defineString("META_WHATSAPP_PHONE_NUMBER_ID", { default: "" });
export const META_WHATSAPP_BUSINESS_ACCOUNT_ID = defineString("META_WHATSAPP_BUSINESS_ACCOUNT_ID", { default: "" });
export const META_GRAPH_API_VERSION = defineString("META_GRAPH_API_VERSION", { default: "v21.0" });

export const WHATSAPP_SECRETS = [META_WHATSAPP_ACCESS_TOKEN, META_WHATSAPP_APP_SECRET, META_WHATSAPP_VERIFY_TOKEN];

/**
 * @lsc/server reads WhatsApp settings from process.env. Secrets bound to a function are exposed
 * as env vars automatically; string params are copied here at invocation time.
 */
export function exposeParams(): void {
  process.env.META_WHATSAPP_PHONE_NUMBER_ID ||= META_WHATSAPP_PHONE_NUMBER_ID.value();
  process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID ||= META_WHATSAPP_BUSINESS_ACCOUNT_ID.value();
  process.env.META_GRAPH_API_VERSION ||= META_GRAPH_API_VERSION.value();
}

/** Google Business Profile API (review sync). OAuth client + refresh token of a profile manager. */
export const GBP_CLIENT_SECRET = defineSecret("GBP_CLIENT_SECRET");
export const GBP_REFRESH_TOKEN = defineSecret("GBP_REFRESH_TOKEN");
export const GBP_CLIENT_ID = defineString("GBP_CLIENT_ID", { default: "" });
export const GBP_ACCOUNT_ID = defineString("GBP_ACCOUNT_ID", { default: "" });
export const GBP_LOCATION_ID = defineString("GBP_LOCATION_ID", { default: "" });

export function exposeGbpParams(): void {
  process.env.GBP_CLIENT_ID ||= GBP_CLIENT_ID.value();
  process.env.GBP_ACCOUNT_ID ||= GBP_ACCOUNT_ID.value();
  process.env.GBP_LOCATION_ID ||= GBP_LOCATION_ID.value();
}
