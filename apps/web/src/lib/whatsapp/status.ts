import "server-only";
import { maskIdentifier } from "@lsc/business-rules";
import type { WhatsAppConnectionStatus } from "@lsc/shared-types";
import type { ServerEnv } from "@/lib/env/server-env";

/**
 * Compute the public connection status from server configuration.
 * SECURITY: returns only booleans and masked identifiers — never token values.
 *
 * Phase 1 never reports "connected": a connected state requires a successful verification
 * call to the Graph API (`GET /{phone-number-id}`), implemented with messaging in Phase 4.
 */
export function computeWhatsAppStatus(env: ServerEnv, now = new Date()): WhatsAppConnectionStatus {
  const hasIds = !!env.WHATSAPP_PHONE_NUMBER_ID && !!env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const hasAccessToken = !!env.WHATSAPP_ACCESS_TOKEN;
  return {
    state: hasIds && hasAccessToken ? "disconnected" : "not_configured",
    hasAccessToken,
    hasAppSecret: !!env.WHATSAPP_APP_SECRET,
    hasVerifyToken: !!env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    phoneNumberIdMasked: env.WHATSAPP_PHONE_NUMBER_ID
      ? maskIdentifier(env.WHATSAPP_PHONE_NUMBER_ID)
      : null,
    businessAccountIdMasked: env.WHATSAPP_BUSINESS_ACCOUNT_ID
      ? maskIdentifier(env.WHATSAPP_BUSINESS_ACCOUNT_ID)
      : null,
    apiVersion: env.WHATSAPP_API_VERSION,
    webhook: { verified: false, lastEventAt: null },
    checkedAt: now.toISOString(),
  };
}
