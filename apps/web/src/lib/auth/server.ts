import "server-only";
import type { UserRole } from "@lsc/constants";
import { can, type Permission } from "@lsc/business-rules";
import { AppError } from "@/lib/errors";
import { getAdminAuth, isAdminConfigured } from "@/lib/firebase/admin";

export interface VerifiedCaller {
  uid: string;
  role: UserRole;
}

function bearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

/**
 * Authenticate the caller with a Firebase ID token and authorize by role custom claim.
 * Used by every privileged route handler. Phase 1 clients never hold a token, so these
 * routes correctly respond 401 — the boundary is real, sign-in arrives in Phase 2.
 */
export async function requirePermission(
  req: Request,
  permission: Permission,
): Promise<VerifiedCaller> {
  const token = bearerToken(req);
  if (!token) throw new AppError("UNAUTHENTICATED", "Authentication required.");
  if (!isAdminConfigured())
    throw new AppError("NOT_CONFIGURED", "Firebase Admin is not configured on the server.");

  let decoded: Awaited<ReturnType<ReturnType<typeof getAdminAuth>["verifyIdToken"]>>;
  try {
    decoded = await getAdminAuth().verifyIdToken(token, true);
  } catch (cause) {
    throw new AppError("UNAUTHENTICATED", "Invalid or expired session.", { cause });
  }
  const role = decoded.role as UserRole | undefined;
  if (!can(role, permission)) throw new AppError("FORBIDDEN", "Insufficient permissions.");
  return { uid: decoded.uid, role: role! };
}
