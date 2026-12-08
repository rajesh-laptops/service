import "@/lib/storage/bucket-default";
import { newRequestId, ok } from "@/lib/api/server";
import { getMediaStorageStatus } from "@/lib/storage/provider";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Non-sensitive readiness status for external media storage (never returns credentials). */
export async function GET() {
  return ok(getMediaStorageStatus(), newRequestId());
}
