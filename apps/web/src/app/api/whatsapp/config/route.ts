import { COLLECTIONS, SETTINGS_DOCS } from "@lsc/constants";
import { whatsappConfigSchema } from "@lsc/validation";
import { ok, parseJsonBody, withApiHandler } from "@/lib/api/server";
import { requirePermission } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

/**
 * Save PUBLIC WhatsApp configuration (IDs + API version). The access token is never accepted
 * here — it is managed as a server secret. Order: authenticate → authorize → validate → write.
 */
export const PUT = withApiHandler("whatsapp.config.update", async (req, { requestId }) => {
  const caller = await requirePermission(req, "whatsapp.configure");
  const input = await parseJsonBody(req, whatsappConfigSchema.strict());
  await getAdminDb()
    .collection(COLLECTIONS.settings)
    .doc(SETTINGS_DOCS.whatsapp)
    .set({ ...input, updatedAt: new Date().toISOString(), updatedBy: caller.uid }, { merge: true });
  return ok({ saved: true as const }, { requestId });
});
