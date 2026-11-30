import { USER_ROLES, type UserRole } from "@lsc/constants";

/**
 * Security helpers. Phase 2 adds a callable/admin endpoint that sets `{ role, linkedRecordId }`
 * custom claims; Firestore rules rely on these claims exclusively.
 */
export function isValidRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}
