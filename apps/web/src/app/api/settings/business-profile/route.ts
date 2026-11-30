import { COLLECTIONS, SETTINGS_DOCS } from "@lsc/constants";
import { businessProfileSchema } from "@lsc/validation";
import { ok, parseJsonBody, withApiHandler } from "@/lib/api/server";
import { requirePermission } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

export const PUT = withApiHandler("settings.businessProfile.update", async (req, { requestId }) => {
  const caller = await requirePermission(req, "settings.manage");
  const input = await parseJsonBody(req, businessProfileSchema);
  await getAdminDb()
    .collection(COLLECTIONS.settings)
    .doc(SETTINGS_DOCS.businessProfile)
    .set({ ...input, updatedAt: new Date().toISOString(), updatedBy: caller.uid }, { merge: true });
  return ok({ saved: true as const }, { requestId });
});
