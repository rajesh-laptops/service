import { timingSafeEqual } from "node:crypto";
import { processWhatsAppWebhookPayload, verifyWhatsAppWebhookSignature, whatsappCloudConfig } from "@lsc/server";
import { handleError, newRequestId, ok } from "@/lib/api/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function safeMatch(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Meta WhatsApp Cloud API webhook verification (`hub.challenge`). */
export async function GET(req: Request) {
  const cfg = whatsappCloudConfig();
  if (!cfg.webhookVerifyToken) {
    return new Response("WhatsApp webhook verify token is not configured.", { status: 503 });
  }
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode") ?? "";
  const token = url.searchParams.get("hub.verify_token") ?? "";
  const challenge = url.searchParams.get("hub.challenge") ?? "";
  if (mode !== "subscribe" || !challenge || !safeMatch(token, cfg.webhookVerifyToken)) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(challenge, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Meta WhatsApp Cloud API webhook events (sent / delivered / read / failed status updates). */
export async function POST(req: Request) {
  const requestId = newRequestId();
  try {
    const cfg = whatsappCloudConfig();
    if (!cfg.appSecret) {
      return new Response("WhatsApp app secret is not configured.", { status: 503 });
    }
    const signature = req.headers.get("x-hub-signature-256");
    if (!signature) {
      return new Response("Missing signature", { status: 401 });
    }
    const rawBody = await req.text();
    if (!verifyWhatsAppWebhookSignature(rawBody, signature, cfg.appSecret)) {
      return new Response("Invalid signature", { status: 403 });
    }
    const payload = JSON.parse(rawBody) as unknown;
    const result = await processWhatsAppWebhookPayload(payload);
    return ok(result, requestId);
  } catch (error) {
    return handleError(error, "whatsapp.webhook", requestId);
  }
}
