import { DEFAULT_GRAPH_API_VERSION } from "@lsc/constants";

export interface WhatsAppConfig {
  accessToken: string | null;
  phoneNumberId: string | null;
  businessAccountId: string | null;
  verifyToken: string | null;
  appSecret: string | null;
  /** Meta App ID (optional): lets the app register its own webhook with Meta. */
  appId: string | null;
  apiVersion: string;
}

/** Secrets are read from server environment / Secret Manager only — never from Firestore or the browser. */
export function readWhatsAppConfig(env: Record<string, string | undefined> = process.env): WhatsAppConfig {
  // Values copied from Meta's pages often carry invisible characters (bidi isolates such as U+2069,
  // zero-width spaces, BOM). Strip them so IDs and tokens are exactly what Meta expects.
  const clean = (x: string) => x.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "").trim();
  const v = (a: string, b: string) => clean(env[a] || env[b] || "") || null;
  return {
    accessToken: v("META_WHATSAPP_ACCESS_TOKEN", "WHATSAPP_ACCESS_TOKEN"),
    phoneNumberId: v("META_WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_PHONE_NUMBER_ID"),
    businessAccountId: v("META_WHATSAPP_BUSINESS_ACCOUNT_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID"),
    verifyToken: v("META_WHATSAPP_VERIFY_TOKEN", "WHATSAPP_WEBHOOK_VERIFY_TOKEN"),
    appSecret: v("META_WHATSAPP_APP_SECRET", "WHATSAPP_APP_SECRET"),
    appId: v("META_APP_ID", "WHATSAPP_APP_ID"),
    apiVersion: v("META_GRAPH_API_VERSION", "WHATSAPP_API_VERSION") ?? DEFAULT_GRAPH_API_VERSION,
  };
}

/** Sending requires the access token and phone number id. */
export function isSendConfigured(c: WhatsAppConfig = readWhatsAppConfig()): boolean {
  return !!c.accessToken && !!c.phoneNumberId;
}

const mask = (v: string | null) => (v ? `••••${v.slice(-4)}` : null);

/** Public status: booleans and masked ids only. */
export function whatsappPublicStatus(c: WhatsAppConfig = readWhatsAppConfig()) {
  return {
    configured: isSendConfigured(c),
    hasAccessToken: !!c.accessToken,
    hasAppSecret: !!c.appSecret,
    hasVerifyToken: !!c.verifyToken,
    hasAppId: !!c.appId,
    phoneNumberIdMasked: mask(c.phoneNumberId),
    businessAccountIdMasked: mask(c.businessAccountId),
    apiVersion: c.apiVersion,
  };
}
