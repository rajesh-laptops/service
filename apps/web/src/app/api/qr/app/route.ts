import { NextResponse, type NextRequest } from "next/server";

/**
 * Smart "App download" link used by QR codes that have both store links: sends iPhones/iPads to
 * the App Store and everyone else to Google Play. Only those two store hosts are accepted, so this
 * can't be used as an open redirect.
 */
const ALLOWED = { a: ["play.google.com"], i: ["apps.apple.com", "itunes.apple.com"] } as const;

function safe(raw: string | null, hosts: readonly string[]): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    return u.protocol === "https:" && hosts.includes(host) ? u.toString() : null;
  } catch {
    return null;
  }
}

export function GET(req: NextRequest) {
  const android = safe(req.nextUrl.searchParams.get("a"), ALLOWED.a);
  const ios = safe(req.nextUrl.searchParams.get("i"), ALLOWED.i);
  const ua = req.headers.get("user-agent") ?? "";
  const target = /iPhone|iPad|iPod|Macintosh.*Mobile/i.test(ua) ? (ios ?? android) : (android ?? ios);
  if (!target) return NextResponse.json({ error: "Invalid app link" }, { status: 400 });
  return NextResponse.redirect(target, 302);
}
