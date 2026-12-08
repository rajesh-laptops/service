import { buildGbpAuthUrl, createGbpOAuthState, gbpRedirectUri } from "@lsc/server";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session/server";

export const dynamic = "force-dynamic";

function requestHost(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  return fwd || req.nextUrl.host;
}

function isHttps(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return proto ? proto === "https" : req.nextUrl.protocol === "https:";
}

/** Admin starts "Connect Google": redirect to Google's consent screen (business.manage, offline). */
export async function GET(req: NextRequest) {
  const redirectUri = gbpRedirectUri();
  const callbackUrl = new URL(redirectUri);
  const host = requestHost(req);

  // The state cookie must be set on the exact origin Google returns to (redirect_uri's host),
  // otherwise starting from www./preview URLs fails with "state mismatch" after sign-in.
  if (host !== callbackUrl.host && !host.startsWith("localhost") && !host.startsWith("127.0.0.1")) {
    return NextResponse.redirect(new URL("/api/google/oauth/start", callbackUrl.origin));
  }

  const returnOrigin = host.startsWith("localhost") || host.startsWith("127.0.0.1") ? req.nextUrl.origin : callbackUrl.origin;
  const back = (q: string) => NextResponse.redirect(new URL(`/admin/reviews?${q}`, returnOrigin));

  const session = await getSession();
  if (session.kind !== "ok" || (session.caller.role !== "admin" && !session.caller.permissions.includes("settings.manage"))) {
    return NextResponse.redirect(new URL("/login?next=/admin/reviews", returnOrigin));
  }
  let url: string;
  const state = createGbpOAuthState(redirectUri);
  try {
    url = buildGbpAuthUrl(state);
  } catch {
    return back("gbp=error&reason=client_not_configured");
  }
  const res = NextResponse.redirect(url);
  // CSRF protection: the callback must bring back the same signed random state bound to redirectUri.
  res.cookies.set("gbp_oauth_state", state, {
    httpOnly: true,
    secure: isHttps(req),
    sameSite: "lax",
    path: "/api/google/oauth",
    maxAge: 600,
  });
  return res;
}
