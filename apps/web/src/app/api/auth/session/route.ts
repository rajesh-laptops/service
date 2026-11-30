import { NextResponse } from "next/server";
import { AppError, adminAuth, loadCaller } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/session/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Exchange a fresh ID token for an httpOnly session cookie used by server-side portal guards. */
export async function POST(req: Request) {
  const requestId = newRequestId();
  try {
    const { idToken } = (await req.json().catch(() => ({}))) as { idToken?: string };
    if (!idToken) throw new AppError("VALIDATION_FAILED", "Missing token.");
    const decoded = await adminAuth().verifyIdToken(idToken, true).catch((cause) => {
      throw new AppError("UNAUTHENTICATED", "Invalid session.", { cause });
    });
    // Only recently signed-in tokens may mint a session cookie.
    if (Date.now() / 1000 - decoded.auth_time > 10 * 60) throw new AppError("UNAUTHENTICATED", "Please sign in again.");
    const caller = await loadCaller(decoded.uid);
    if (!caller) throw new AppError("FORBIDDEN", "This account is not registered.");
    if (caller.status !== "active") throw new AppError("ACCOUNT_INACTIVE", "Your account is not active.");
    const cookie = await adminAuth().createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 });
    const res = ok({ role: caller.role }, requestId);
    res.cookies.set(SESSION_COOKIE, cookie, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
    return res;
  } catch (error) {
    return handleError(error, "auth.session", requestId);
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true, data: { signedOut: true } });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
