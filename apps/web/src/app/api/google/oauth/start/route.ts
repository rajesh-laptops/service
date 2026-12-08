import { randomBytes } from "node:crypto";
import { buildGbpAuthUrl, gbpRedirectUri } from "@lsc/server";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session/server";

export const dynamic = "force-dynamic";

const back = (req: NextRequest, q: string) => NextResponse.redirect(new URL(`/admin/reviews?${q}`, req.nextUrl.origin));

/** Admin starts "Connect Google": redirect to Google's consent screen (business.manage, offline). */
export async function GET(req: NextRequest) {
  // The state cookie must be set on the same host Google returns to (the redirect URI's host),
  // otherwise starting from www./preview URLs fails with "state mismatch" after sign-in.
  const callbackHost = new URL(gbpRedirectUri()).host;
  if (req.nextUrl.host !== callbackHost && !req.nextUrl.host.startsWith("localhost")) {
    const canonical = new URL(gbpRedirectUri());
    return NextResponse.redirect(new URL("/api/google/oauth/start", canonical.origin));
  }
  const session = await getSession();
  if (session.kind !== "ok" || (session.caller.role !== "admin" && !session.caller.permissions.includes("settings.manage"))) {
    return NextResponse.redirect(new URL("/login?next=/admin/reviews", req.nextUrl.origin));
  }
  let url: string;
  const state = randomBytes(24).toString("base64url");
  try {
    url = buildGbpAuthUrl(state);
  } catch {
    return back(req, "gbp=error&reason=client_not_configured");
  }
  const res = NextResponse.redirect(url);
  // CSRF protection: the callback must bring back the same random state.
  res.cookies.set("gbp_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/google/oauth", maxAge: 600 });
  return res;
}
