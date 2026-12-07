import { defineSecret, defineString } from "firebase-functions/params";

/** Region closest to the business (Mumbai). */
export const REGION = "asia-south1";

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
