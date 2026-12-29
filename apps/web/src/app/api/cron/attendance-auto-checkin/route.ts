import { autoCheckInAttendance } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { withDeadline } from "@/lib/cron/deadline";
import { verifyCronAuth } from "@/lib/cron/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Stop well before the platform limit if something hangs. */
export const maxDuration = 120;

/**
 * 11:00 IST automatic attendance for staff who have not checked in (working days only). Runs on the server (Vercel Cron, backed up by a Firebase scheduled function);
 * idempotent, so running twice never duplicates anything.
 */
async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    return ok(await withDeadline(autoCheckInAttendance(), 90_000, "autoCheckInAttendance"), requestId);
  } catch (error) {
    return handleError(error, "cron.attendance-auto-checkin", requestId);
  }
}

export const GET = run;
export const POST = run;
