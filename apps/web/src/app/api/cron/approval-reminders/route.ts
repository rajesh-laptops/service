import { enqueueApprovalReminders } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { verifyCronAuth } from "@/lib/cron/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    const enqueued = await enqueueApprovalReminders();
    return ok({ enqueued }, requestId);
  } catch (error) {
    return handleError(error, "cron.approval-reminders", requestId);
  }
}

export const GET = run;
export const POST = run;
