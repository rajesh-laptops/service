import { timingSafeEqual } from "node:crypto";
import { completeGbpOAuth } from "@lsc/server";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Google redirects here after consent. Stores the refresh token server-side, never in the browser. */
export async function GET(req: NextRequest) {
  const done = (q: string) => {
    const res = NextResponse.redirect(new URL(`/admin/reviews?${q}`, req.nextUrl.origin));
    res.cookies.set("gbp_oauth_state", "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/google/oauth", maxAge: 0 });
    return res;
  };
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return done(`gbp=error&reason=${encodeURIComponent(p.get("error")!)}`);
  const state = p.get("state") ?? "";
  const expected = req.cookies.get("gbp_oauth_state")?.value ?? "";
  if (!state || !expected || !same(state, expected)) return done("gbp=error&reason=state_mismatch");
  const session = await getSession();
  if (session.kind !== "ok" || (session.caller.role !== "admin" && !session.caller.permissions.includes("settings.manage"))) return done("gbp=error&reason=not_admin");
  const code = p.get("code");
  if (!code) return done("gbp=error&reason=no_code");
  try {
    const r = await completeGbpOAuth(code, { uid: session.caller.uid, name: session.caller.displayName });
    return done(`gbp=connected&locations=${r.locations}`);
  } catch (e) {
    return done(`gbp=error&reason=${encodeURIComponent(e instanceof Error ? e.message.slice(0, 200) : "failed")}`);
  }
}
