import "@/lib/storage/bucket-default";
import { AppError, isPrivateMediaPath, signedMediaUrl } from "@lsc/server";
import { handleError, newRequestId } from "@/lib/api/server";
import { getSession } from "@/lib/session/server";
import { canReadPrivateMedia } from "@/lib/storage/access";
import { canAccessRepairMedia } from "@/lib/storage/repair-media";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Private media (attendance selfies, service photos, dealer submissions) is only reachable here:
 * the signed-in user is checked, then the browser is redirected to a signed URL valid for 5 minutes.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const requestId = newRequestId();
  try {
    const { path: segments } = await ctx.params;
    const path = segments.map((s) => decodeURIComponent(s)).join("/");
    if (!path || path.includes("..") || !/^[A-Za-z0-9/_.-]{3,400}$/.test(path) || !isPrivateMediaPath(path)) {
      throw new AppError("NOT_FOUND", "File not found.");
    }
    const session = await getSession();
    if (session.kind !== "ok") throw new AppError("UNAUTHENTICATED", "Please sign in to view this file.");
    const allowed = path.startsWith("repairs/") ? await canAccessRepairMedia(session.caller, path.split("/")[1] ?? "", "read") : canReadPrivateMedia(session.caller, path);
    if (session.caller.status !== "active" || !allowed) {
      throw new AppError("FORBIDDEN", "You do not have access to this file.");
    }
    const url = await signedMediaUrl(path, 300);
    if (!url) {
      return new Response("This file is no longer available (attendance photos are deleted after 30 days).", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", "X-Request-Id": requestId },
      });
    }
    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": "private, max-age=240", "Referrer-Policy": "no-referrer", "X-Request-Id": requestId },
    });
  } catch (error) {
    return handleError(error, "media.get", requestId);
  }
}
