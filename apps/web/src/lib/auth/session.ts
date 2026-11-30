import type { UserRole } from "@lsc/constants";

/**
 * Client-visible session shape. Phase 1 has no sign-in, so the shell renders an explicit
 * unauthenticated admin preview. Phase 2 replaces `getPreviewSession` with Firebase Auth
 * state + custom claims ({ role }) verified on the server.
 */
export interface SessionUser {
  authenticated: boolean;
  uid: string | null;
  displayName: string | null;
  email: string | null;
  role: UserRole;
  photoUrl?: string;
}

export function getPreviewSession(): SessionUser {
  return { authenticated: false, uid: null, displayName: null, email: null, role: "admin" };
}
