import { rebuildDashboardAggregates } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { verifyCronAuth } from "@/lib/cron/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Stop well before the platform limit if something hangs. */
export const maxDuration = 300;

async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    const result = await rebuildDashboardAggregates(null);
    return ok(result, requestId);
  } catch (error) {
    return handleError(error, "cron.rebuild-aggregates", requestId);
  }
}

export const GET = run;
export const POST = run;
