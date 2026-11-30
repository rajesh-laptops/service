import { NextResponse, type NextRequest } from "next/server";

/** Forwards the requested path so server-side portal guards can return users to the exact page after sign-in. */
export function proxy(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.set("x-pathname", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/admin/:path*", "/staff/:path*", "/dealer/:path*", "/customer/:path*"] };
