import type { Caller } from "@lsc/server";

/** Who may view a private file. Mirrors the upload rules in /api/uploads and firebase/storage.rules. */
export function canReadPrivateMedia(caller: Caller, path: string): boolean {
  const parts = path.split("/");
  const can = (perm: Caller["permissions"][number]) => caller.role === "admin" || (caller.role === "staff" && caller.permissions.includes(perm));
  if (parts[0] === "attendance") return parts[1] === caller.uid || can("attendance.manage") || can("staff.manage");
  if (parts[0] === "customers") {
    if (can("services.view") || can("bookings.view")) return true;
    return caller.role === "customer" && !!caller.customerId && parts[1] === caller.customerId;
  }
  if (parts[0] === "dealers" && parts[2] === "submissions") {
    if (can("dealers.view") || can("dealers.manage")) return true;
    return caller.role === "dealer" && !!caller.dealerId && parts[1] === caller.dealerId;
  }
  return false;
}
