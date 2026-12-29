import { sendAttendanceReminders } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { withDeadline } from "@/lib/cron/deadline";
import { verifyCronAuth } from "@/lib/cron/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Stop well before the platform limit if something hangs. */
export const maxDuration = 120;

/**
 * 10:00 IST reminder to staff who have not checked in (working days only). Runs on the server (Vercel Cron, backed up by a Firebase scheduled function);
 * idempotent, so running twice never duplicates anything.
 */
async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    return ok(await withDeadline(sendAttendanceReminders(), 90_000, "sendAttendanceReminders"), requestId);
  } catch (error) {
    return handleError(error, "cron.attendance-reminder", requestId);
  }
}

export const GET = run;
export const POST = run;
