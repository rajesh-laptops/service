import type { WhatsAppConnectionStatus, WhatsAppTemplate } from "@lsc/shared-types";
import type { WhatsAppConfigInput } from "@lsc/validation";
import { getDemoData } from "@/features/demo/data";
import { apiRequest } from "@/lib/api/client";
import type { DataSource } from "@/lib/data/source";

/** Connection status is computed on the server from secret configuration; tokens are never returned. */
export function fetchWhatsAppStatus() {
  return apiRequest<WhatsAppConnectionStatus>("/api/whatsapp/status");
}

/** Saves public configuration. Requires an authenticated admin (server enforced). */
export function saveWhatsAppConfig(input: WhatsAppConfigInput) {
  return apiRequest<{ saved: true }>("/api/whatsapp/config", { method: "PUT", json: input });
}

/** Templates are synced from Meta in Phase 4. Demo preview shows sample templates. */
export async function listTemplates(source: DataSource): Promise<WhatsAppTemplate[]> {
  if (source === "demo") return getDemoData().templates;
  return [];
}
