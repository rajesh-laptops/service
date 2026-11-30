import { COLLECTIONS } from "@lsc/constants";
import * as logger from "firebase-functions/logger";
import { onRequest } from "firebase-functions/v2/https";
import { db } from "../shared/admin";
import { REGION, WHATSAPP_APP_SECRET, WHATSAPP_WEBHOOK_VERIFY_TOKEN } from "../shared/config";
import { verifyMetaSignature, verifySubscription } from "./signature";

interface WebhookPayload {
  object?: string;
  entry?: {
    id?: string;
    changes?: { field?: string; value?: { statuses?: unknown[]; messages?: unknown[] } }[];
  }[];
}

/**
 * WhatsApp Cloud API webhook (integration boundary).
 * Phase 1: verifies the subscription handshake and request signatures, and records event
 * metadata for Webhook Monitoring. It NEVER sends messages. Message/status processing and
 * automation are implemented in Phase 4.
 */
export const whatsappWebhook = onRequest(
  {
    region: REGION,
    secrets: [WHATSAPP_APP_SECRET, WHATSAPP_WEBHOOK_VERIFY_TOKEN],
    cors: false,
    maxInstances: 10,
  },
  async (req, res) => {
    if (req.method === "GET") {
      const challenge = verifySubscription(
        req.query as Record<string, unknown>,
        WHATSAPP_WEBHOOK_VERIFY_TOKEN.value(),
      );
      if (challenge === null) {
        logger.warn("whatsapp.webhook.verify_rejected");
        res.sendStatus(403);
        return;
      }
      await db()
        .collection(COLLECTIONS.settings)
        .doc("whatsappWebhook")
        .set({ verified: true, verifiedAt: new Date().toISOString() }, { merge: true });
      res.status(200).type("text/plain").send(challenge);
      return;
    }

    if (req.method !== "POST") {
      res.sendStatus(405);
      return;
    }

    if (
      !verifyMetaSignature(req.rawBody, req.get("x-hub-signature-256"), WHATSAPP_APP_SECRET.value())
    ) {
      logger.warn("whatsapp.webhook.bad_signature");
      res.sendStatus(401);
      return;
    }

    const payload = req.body as WebhookPayload;
    const changes = payload.entry?.flatMap((e) => e.changes ?? []) ?? [];
    const summary = {
      object: payload.object ?? null,
      changeCount: changes.length,
      statusCount: changes.reduce((n, c) => n + (c.value?.statuses?.length ?? 0), 0),
      messageCount: changes.reduce((n, c) => n + (c.value?.messages?.length ?? 0), 0),
      receivedAt: new Date().toISOString(),
      processed: false,
    };
    // Store metadata only (no message bodies / phone numbers) until Phase 4 processing exists.
    await db().collection(COLLECTIONS.whatsappWebhookEvents).add(summary);
    logger.info("whatsapp.webhook.received", summary);
    // Meta requires a fast 200 response; processing happens asynchronously in Phase 4.
    res.sendStatus(200);
  },
);
