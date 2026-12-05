import { NextResponse } from "next/server";
import { AppError, adminAuth, loadCaller } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/session/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto") ?? req.headers.get("forwarded") ?? "";
  const origin = req.headers.get("origin") ?? "";
  const referer = req.headers.get("referer") ?? "";
  return (
    /https/i.test(proto) ||
    origin.startsWith("https://") ||
    referer.startsWith("https://") ||
    req.url.startsWith("https://")
  );
}

/** Exchange a fresh ID token for an httpOnly session cookie used by server-side portal guards. */
export async function POST(req: Request) {
  const requestId = newRequestId();
  try {
    const { idToken, remember = true } = (await req.json().catch(() => ({}))) as { idToken?: string; remember?: boolean };
    if (!idToken) throw new AppError("VALIDATION_FAILED", "Missing token.");
    const decoded = await adminAuth().verifyIdToken(idToken, true).catch((cause) => {
      throw new AppError("UNAUTHENTICATED", "Invalid session.", { cause });
    });
    // Only recently signed-in tokens may mint a session cookie.
    if (Date.now() / 1000 - decoded.auth_time > 10 * 60) throw new AppError("UNAUTHENTICATED", "Please sign in again.");
    const caller = await loadCaller(decoded.uid);
    if (!caller) throw new AppError("FORBIDDEN", "This account is not registered.");
    if (caller.status !== "active") throw new AppError("ACCOUNT_INACTIVE", "Your account is not active.");
    // Customers never get portal sessions: they track repairs with Service ID + OTP instead.
    if (caller.role === "customer") throw new AppError("FORBIDDEN", "Customer accounts are not used. Track your repair with your Service ID.");
    // "Remember me": persistent cookie for 5 days. Otherwise a browser-session cookie (cleared when
    // the browser closes) backed by a server-side expiry of 12 hours.
    const expiresIn = remember ? SESSION_MAX_AGE_SECONDS : 12 * 60 * 60;
    const isHttps = isHttpsRequest(req);
    const sameSite: "lax" | "none" = isHttps && process.env.ALLOW_EMBEDDED_PREVIEW_COOKIES === "true" ? "none" : "lax";
    const cookie = await adminAuth().createSessionCookie(idToken, { expiresIn: expiresIn * 1000 });
    const res = ok({ role: caller.role }, requestId);
    res.cookies.set(SESSION_COOKIE, cookie, {
      httpOnly: true,
      secure: isHttps,
      sameSite,
      path: "/",
      ...(remember ? { maxAge: SESSION_MAX_AGE_SECONDS } : {}),
    });
    return res;
  } catch (error) {
    return handleError(error, "auth.session", requestId);
  }
}

export async function DELETE(req: Request) {
  const isHttps = isHttpsRequest(req);
  const sameSite: "lax" | "none" = isHttps && process.env.ALLOW_EMBEDDED_PREVIEW_COOKIES === "true" ? "none" : "lax";
  const res = NextResponse.json({ ok: true, data: { signedOut: true } });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: isHttps, sameSite, path: "/", maxAge: 0 });
  return res;
}
