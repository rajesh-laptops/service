import { COLLECTIONS } from "@lsc/constants";
import { db, isActiveDealerWithPermission, type Caller } from "@lsc/server";

/**
 * Repair photo access (folder `repairs/{serviceId}/photos/...`). Admin and staff who handle
 * repairs see every repair (no assignment needed); a dealer only the repairs they sent in.
 */
export async function canAccessRepairMedia(caller: Caller, serviceId: string, mode: "read" | "write"): Promise<boolean> {
  if (!/^[A-Za-z0-9]{6,40}$/.test(serviceId)) return false;
  if (caller.role === "admin") return true;
  if (caller.role === "staff") {
    const perms = caller.permissions;
    return mode === "read" ? perms.includes("services.view") || perms.includes("services.update") || perms.includes("services.create") : perms.includes("services.update") || perms.includes("services.create");
  }
  if (caller.role === "dealer" && caller.dealerId) {
    const job = await db().collection(COLLECTIONS.serviceJobs).doc(serviceId).get();
    if (!job.exists || job.get("dealerId") !== caller.dealerId) return false;
    return mode === "read" || (await isActiveDealerWithPermission(caller.dealerId));
  }
  return false;
}
