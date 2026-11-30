import { getAppSecret, getVerifyToken, markWebhookVerified, processWhatsAppWebhook, verifyMetaSignature, verifySubscription } from "@lsc/server";
import { createLogger } from "@/lib/logging";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const log = createLogger("whatsapp:webhook");

/** Meta webhook verification handshake (GET). */
export async function GET(req: Request) {
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  const challenge = verifySubscription(params, getVerifyToken());
  if (challenge === null) {
    log.warn("verify.rejected");
    return new Response("Forbidden", { status: 403 });
  }
  await markWebhookVerified().catch((error) => log.error("verify.persist_failed", { error }));
  return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

/**
 * Event delivery (POST). The raw body must match X-Hub-Signature-256 for the configured app
 * secret; anything else is rejected. Processing is idempotent, so returning 500 on an internal
 * error lets Meta retry safely.
 */
export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer());
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), getAppSecret())) {
    log.warn("signature.invalid");
    return new Response("Invalid signature", { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  try {
    const result = await processWhatsAppWebhook(payload as never);
    log.info("event.processed", result);
    return new Response("OK", { status: 200 });
  } catch (error) {
    log.error("event.failed", { error });
    return new Response("Error", { status: 500 });
  }
}
