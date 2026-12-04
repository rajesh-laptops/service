import { autoSetupWhatsAppIfDue, cleanupExpiredRateLimits, sweepNotificationJobs } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";
import { verifyCronAuth } from "@/lib/cron/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function run(req: Request) {
  const requestId = newRequestId();
  try {
    verifyCronAuth(req);
    // Keep WhatsApp templates submitted and their Meta approval status current (no-op until configured).
    const whatsappSetup = await autoSetupWhatsAppIfDue().catch(() => null);
    const [notifications, rateLimitsDeleted] = await Promise.all([
      sweepNotificationJobs(100),
      cleanupExpiredRateLimits(200),
    ]);
    return ok({ notifications, rateLimitsDeleted, whatsappTemplatesApproved: whatsappSetup?.approved ?? null }, requestId);
  } catch (error) {
    return handleError(error, "cron.sweep-notifications", requestId);
  }
}

export const GET = run;
export const POST = run;
