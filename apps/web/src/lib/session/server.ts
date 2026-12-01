import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { UserRole } from "@lsc/constants";
import { adminAuth, isAdminConfigured, loadCaller, type Caller } from "@lsc/server";
import { createLogger } from "@/lib/logging";
import { PORTAL_HOME, SESSION_COOKIE } from "./constants";

const log = createLogger("session");

export type SessionState =
  | { kind: "ok"; caller: Caller }
  | { kind: "anonymous" }
  | { kind: "inactive"; caller: Caller }
  | { kind: "server_not_configured" };

/**
 * Verify the httpOnly session cookie on the server (signature + revocation) and load the live
 * account. Portal layouts call this on every request, so a suspended or deactivated account loses
 * access immediately, regardless of what the browser shows.
 */
export async function getSession(): Promise<SessionState> {
  if (!isAdminConfigured()) return { kind: "server_not_configured" };
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!cookie) return { kind: "anonymous" };
  try {
    const decoded = await adminAuth().verifySessionCookie(cookie, true);
    const caller = await loadCaller(decoded.uid);
    if (!caller) return { kind: "anonymous" };
    if (caller.status !== "active") return { kind: "inactive", caller };
    return { kind: "ok", caller };
  } catch (error) {
    log.info("session.invalid", { reason: (error as Error).message });
    return { kind: "anonymous" };
  }
}

/** Server-side portal guard. Redirects instead of rendering for anyone outside `roles`. */
export async function requirePortal(roles: readonly UserRole[], nextPath: string): Promise<Caller | "server_not_configured"> {
  const s = await getSession();
  if (s.kind === "server_not_configured") return "server_not_configured";
  if (s.kind === "anonymous") {
    const requested = (await headers()).get("x-pathname");
    const target = requested && requested.startsWith(nextPath) && !requested.startsWith(`${nextPath}/login`) ? requested : nextPath;
    redirect(`/login?next=${encodeURIComponent(target)}`);
  }
  if (s.kind === "inactive") redirect("/login?reason=inactive");
  if (!roles.includes(s.caller.role)) redirect(PORTAL_HOME[s.caller.role]);
  return s.caller;
}
