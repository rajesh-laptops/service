import { onRequest } from "firebase-functions/v2/https";
import { setGlobalOptions } from "firebase-functions/v2";
import { REGION } from "./shared/config";

setGlobalOptions({ region: REGION, maxInstances: 10 });

export { whatsappWebhook } from "./whatsapp/webhook";

/** Lightweight liveness probe for monitoring. */
export const health = onRequest({ region: REGION }, (_req, res) => {
  res.json({ ok: true, service: "lsc-functions", time: new Date().toISOString() });
});
