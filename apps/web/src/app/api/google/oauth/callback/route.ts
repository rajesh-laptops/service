import { completeGbpOAuth, gbpRedirectUri, verifyGbpOAuthState } from "@lsc/server";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function isHttps(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return proto ? proto === "https" : req.nextUrl.protocol === "https:";
}

/** Google redirects here after consent. Stores the refresh token server-side, never in the browser. */
export async function GET(req: NextRequest) {
  const redirectUri = gbpRedirectUri();
  const callbackOrigin = (() => {
    const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.nextUrl.host;
    if (host.startsWith("localhost") || host.startsWith("127.0.0.1")) return req.nextUrl.origin;
    try {
      return new URL(redirectUri).origin;
    } catch {
      return req.nextUrl.origin;
    }
  })();

  const done = (q: string) => {
    const res = NextResponse.redirect(new URL(`/admin/reviews?${q}`, callbackOrigin));
    res.cookies.set("gbp_oauth_state", "", {
      httpOnly: true,
      secure: isHttps(req),
      sameSite: "lax",
      path: "/api/google/oauth",
      maxAge: 0,
    });
    return res;
  };
  const p = req.nextUrl.searchParams;
  if (p.get("error")) {
    const err = p.get("error")!;
    const desc = p.get("error_description");
    const reason = desc ? `${err}: ${desc}` : err;
    return done(`gbp=error&reason=${encodeURIComponent(reason.slice(0, 220))}`);
  }
  const state = p.get("state") ?? "";
  const expected = req.cookies.get("gbp_oauth_state")?.value ?? "";
  if (!verifyGbpOAuthState(state, expected, redirectUri)) return done("gbp=error&reason=state_mismatch");
  const session = await getSession();
  if (session.kind !== "ok" || (session.caller.role !== "admin" && !session.caller.permissions.includes("settings.manage"))) return done("gbp=error&reason=not_admin");
  const code = p.get("code");
  if (!code) return done("gbp=error&reason=no_code");
  try {
    const r = await completeGbpOAuth(code, { uid: session.caller.uid, name: session.caller.displayName });
    return done(`gbp=connected&locations=${r.locations}`);
  } catch (e) {
    return done(`gbp=error&reason=${encodeURIComponent(e instanceof Error ? e.message.slice(0, 220) : "failed")}`);
  }
}
