import { COLLECTIONS } from "@lsc/constants";
import { FieldValue } from "firebase-admin/firestore";
import type { setAvailabilitySchema, z } from "@lsc/validation";
import type { CommandContext } from "../context";
import { db } from "../firebase";
import { businessDateKey } from "../time";

export type Availability = "available" | "away";

/**
 * Picks the technician for a new repair: active staff who can work on repairs and are available
 * (marked "available", or checked in today and not marked "away"), with the fewest active jobs.
 * Ties go to whoever has gone longest without a new job. Returns null when nobody is available —
 * the repair then waits in the unassigned queue for admin/staff to assign.
 */
export async function pickAvailableTechnician(now = new Date()): Promise<{ uid: string; name: string } | null> {
  const c = db();
  const today = businessDateKey(now);
  const [profiles, users] = await Promise.all([
    c.collection(COLLECTIONS.staffProfiles).where("status", "==", "active").limit(200).get(),
    c.collection(COLLECTIONS.users).where("role", "==", "staff").where("status", "==", "active").limit(200).get(),
  ]);
  const canRepair = new Map<string, string>();
  for (const u of users.docs) {
    const perms = (u.get("permissions") as string[] | undefined) ?? [];
    if (perms.includes("services.update")) canRepair.set(u.id, String(u.get("displayName") ?? ""));
  }
  const candidates = profiles.docs.filter((p) => canRepair.has(p.id) && p.get("availability") !== "away");
  if (candidates.length === 0) return null;
  const attendance = await Promise.all(candidates.map((p) => c.collection(COLLECTIONS.attendance).doc(`${p.id}_${today}`).get()));
  const available = candidates.filter((p, i) => {
    const a = attendance[i]!;
    const present = a.exists && !!a.get("checkInAt") && !a.get("checkOutAt");
    return p.get("availability") === "available" || present;
  });
  if (available.length === 0) return null;
  available.sort((a, b) => {
    const load = Number(a.get("activeJobs") ?? 0) - Number(b.get("activeJobs") ?? 0);
    if (load !== 0) return load;
    const at = (a.get("lastAssignedAt") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    const bt = (b.get("lastAssignedAt") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    return at - bt;
  });
  const pick = available[0]!;
  return { uid: pick.id, name: canRepair.get(pick.id) || String(pick.get("name") ?? "") };
}

/** Staff set their own availability for automatic assignment. */
export async function setMyAvailability(ctx: CommandContext, input: z.output<typeof setAvailabilitySchema>) {
  const uid = ctx.caller!.uid;
  await db().collection(COLLECTIONS.staffProfiles).doc(uid).set(
    { availability: input.availability, availabilityUpdatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), updatedBy: uid },
    { merge: true },
  );
  return { availability: input.availability };
}
