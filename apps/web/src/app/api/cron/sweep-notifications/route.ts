import { cleanupExpiredRateLimits, sweepNotificationJobs } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { verifyCronAuth } from "@/lib/cron/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    const [notifications, rateLimitsDeleted] = await Promise.all([
      sweepNotificationJobs(100),
      cleanupExpiredRateLimits(200),
    ]);
    return ok({ notifications, rateLimitsDeleted }, requestId);
  } catch (error) {
    return handleError(error, "cron.sweep-notifications", requestId);
  }
}

export const GET = run;
export const POST = run;
