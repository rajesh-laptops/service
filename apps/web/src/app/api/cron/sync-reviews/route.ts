import { syncGoogleReviews } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { verifyCronAuth } from "@/lib/cron/auth";
import { invalidatePublicCache, revalidatePublicRoutes } from "@/lib/public/cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Stop well before the platform limit if something hangs. */
export const maxDuration = 120;

async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    const result = await syncGoogleReviews(null);
    invalidatePublicCache(["public:reviews"]);
    revalidatePublicRoutes(["public:reviews"]);
    return ok(result, requestId);
  } catch (error) {
    return handleError(error, "cron.sync-reviews", requestId);
  }
}

export const GET = run;
export const POST = run;
