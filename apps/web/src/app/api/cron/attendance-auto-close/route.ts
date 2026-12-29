import { autoCloseAttendance } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { withDeadline } from "@/lib/cron/deadline";
import { verifyCronAuth } from "@/lib/cron/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Stop well before the platform limit if something hangs. */
export const maxDuration = 120;

/**
 * End-of-day attendance close (scheduled after 22:00 IST). Sessions still open are closed at the
 * shift end time and marked as automatic checkouts. Runs on the server; no browser needs to be open.
 */
async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    return ok(await withDeadline(autoCloseAttendance(), 90_000, "autoCloseAttendance"), requestId);
  } catch (error) {
    return handleError(error, "cron.attendance-auto-close", requestId);
  }
}

export const GET = run;
export const POST = run;
