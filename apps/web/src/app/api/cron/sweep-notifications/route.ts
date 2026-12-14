import "@/lib/storage/bucket-default";
import { autoCloseAttendance, cleanupExpiredRateLimits, ensureMediaLifecycle, mediaBucketName } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { verifyCronAuth } from "@/lib/cron/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Stop well before the platform limit if something hangs. */
export const maxDuration = 120;

async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    // Safety net: close any attendance session a missed 22:00 run left open (marked automatic).
    const attendance = await autoCloseAttendance().catch(() => null);
    // Firebase Storage: keep the "delete attendance selfies after 30 days" bucket rule in place.
    const mediaLifecycle = mediaBucketName() ? await ensureMediaLifecycle().catch(() => null) : null;
    const rateLimitsDeleted = await cleanupExpiredRateLimits(200);
    return ok({ rateLimitsDeleted, attendanceAutoClosed: attendance?.closed ?? null, mediaLifecycle }, requestId);
  } catch (error) {
    return handleError(error, "cron.daily-maintenance", requestId);
  }
}

export const GET = run;
export const POST = run;
