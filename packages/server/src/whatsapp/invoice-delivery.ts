import { createHmac, timingSafeEqual } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { writeAuditNow } from "../audit";
import { SYSTEM_ACTOR } from "../context";
import type { Actor } from "@lsc/shared-types";
import { AppError, notFound } from "../errors";
import { db } from "../firebase";
import { renderProductInvoicePdf, type ProductInvoicePdfInput } from "../pdf/product-invoice";

export const INVOICE_WHATSAPP_TEMPLATE_NAME = "invoice_generated";
export const INVOICE_WHATSAPP_TEMPLATE_CATEGORY = "UTILITY";
export const INVOICE_WHATSAPP_TEMPLATE_LANGUAGE = "en";

export type WhatsAppDeliveryStatus = "not_configured" | "sending" | "sent" | "delivered" | "read" | "failed";

export interface WhatsAppDeliveryState {
  status: WhatsAppDeliveryStatus;
  templateName: string;
  templateLanguage: string;
  recipientPhone: string | null;
  messageId: string | null;
  mediaId: string | null;
  attempts: number;
  lastAttemptAtMs: number | null;
  sentAtMs: number | null;
  deliveredAtMs: number | null;
  readAtMs: number | null;
  lastError: string | null;
}

export interface WhatsAppCloudConfig {
  configured: boolean;
  accessToken: string;
  phoneNumberId: string;
  businessAccountId: string;
  apiVersion: string;
  templateName: string;
  templateLanguage: string;
  appSecret: string;
  webhookVerifyToken: string;
  missing: string[];
}

function cleanEnv(value: string | undefined): string {
  if (!value) return "";
  let s = value.replace(/[\r\n]+/g, "").trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function whatsappCloudConfig(env: NodeJS.ProcessEnv = process.env): WhatsAppCloudConfig {
  const accessToken = cleanEnv(env.WHATSAPP_ACCESS_TOKEN ?? env.META_WHATSAPP_ACCESS_TOKEN);
  const phoneNumberId = cleanEnv(env.WHATSAPP_PHONE_NUMBER_ID ?? env.META_WHATSAPP_PHONE_NUMBER_ID);
  const businessAccountId = cleanEnv(env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? env.META_WHATSAPP_BUSINESS_ACCOUNT_ID);
  const rawVersion = cleanEnv(env.WHATSAPP_API_VERSION ?? env.META_WHATSAPP_API_VERSION) || "v21.0";
  const apiVersion = /^v\d+\.\d+$/.test(rawVersion) ? rawVersion : "v21.0";
  const templateName = cleanEnv(env.WHATSAPP_TEMPLATE_INVOICE_NAME) || INVOICE_WHATSAPP_TEMPLATE_NAME;
  const templateLanguage = cleanEnv(env.WHATSAPP_TEMPLATE_INVOICE_LANGUAGE) || INVOICE_WHATSAPP_TEMPLATE_LANGUAGE;
  const appSecret = cleanEnv(env.WHATSAPP_APP_SECRET ?? env.META_APP_SECRET);
  const webhookVerifyToken = cleanEnv(env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? env.META_WHATSAPP_VERIFY_TOKEN);
  const missing: string[] = [];
  if (!accessToken) missing.push("WHATSAPP_ACCESS_TOKEN");
  if (!phoneNumberId) missing.push("WHATSAPP_PHONE_NUMBER_ID");
  return {
    configured: missing.length === 0,
    accessToken,
    phoneNumberId,
    businessAccountId,
    apiVersion,
    templateName,
    templateLanguage,
    appSecret,
    webhookVerifyToken,
    missing,
  };
}

export function whatsappCloudHealth(env: NodeJS.ProcessEnv = process.env) {
  const cfg = whatsappCloudConfig(env);
  return {
    mode: cfg.configured ? ("cloud-api" as const) : ("click-to-chat" as const),
    configured: cfg.configured,
    templateName: cfg.templateName,
    templateLanguage: cfg.templateLanguage,
    webhookConfigured: Boolean(cfg.appSecret && cfg.webhookVerifyToken),
    missing: cfg.missing,
  };
}

/** Meta template parameter sanitization: no newlines, tabs, or >4 consecutive spaces. */
function cleanParamText(value: string, fallback: string, maxLen = 120): string {
  const cleaned = value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!cleaned) return fallback;
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

/**
 * Parameter {{4}} for template `invoice_generated` MUST omit the `₹` symbol because
 * the approved template text literally reads `Total Amount: ₹{{4}}`.
 */
export function formatWhatsAppAmount(totalPaise: number): string {
  const safe = Number.isFinite(totalPaise) ? Math.max(0, totalPaise) : 0;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe / 100);
  return formatted.replace(/[₹\s]/g, "");
}

export function formatWhatsAppProductLabel(
  items: readonly { productName: string; brand?: string | null; model?: string | null }[],
): string {
  if (!items.length) return "Laptop service / product";
  const first = items[0]!;
  const name = first.productName.trim();
  const brand = first.brand?.trim() ?? "";
  const includeBrand = brand && !name.toLowerCase().startsWith(brand.toLowerCase());
  const head = [includeBrand ? brand : "", name, items.length === 1 ? first.model?.trim() : ""].filter(Boolean).join(" ");
  if (items.length === 1) return cleanParamText(head, "Laptop product", 120);
  return cleanParamText(`${head} + ${items.length - 1} more`, "Multiple products", 120);
}

export function formatWhatsAppPaymentStatusLabel(status: "paid" | "partial" | "unpaid"): string {
  if (status === "paid") return "Paid";
  if (status === "partial") return "Partial";
  return "Unpaid";
}

export function formatWhatsAppPhoneDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) digits = `91${digits}`;
  else if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) digits = `91${digits.slice(1)}`;
  return digits.length >= 11 && digits.length <= 15 && /^[1-9]\d+$/.test(digits) ? digits : null;
}

export function buildInvoiceTemplatePayload(o: {
  to: string;
  mediaId: string;
  filename: string;
  customerName: string;
  invoiceNumber: string;
  productLabel: string;
  totalPaise: number;
  paymentStatus: "paid" | "partial" | "unpaid";
  templateName?: string;
  templateLanguage?: string;
}) {
  return {
    messaging_product: "whatsapp" as const,
    recipient_type: "individual" as const,
    to: o.to,
    type: "template" as const,
    template: {
      name: o.templateName || INVOICE_WHATSAPP_TEMPLATE_NAME,
      language: { code: o.templateLanguage || INVOICE_WHATSAPP_TEMPLATE_LANGUAGE },
      components: [
        {
          type: "header" as const,
          parameters: [
            {
              type: "document" as const,
              document: {
                id: o.mediaId,
                filename: o.filename,
              },
            },
          ],
        },
        {
          type: "body" as const,
          parameters: [
            { type: "text" as const, text: cleanParamText(o.customerName, "Customer", 80) },
            { type: "text" as const, text: cleanParamText(o.invoiceNumber, "INV", 40) },
            { type: "text" as const, text: cleanParamText(o.productLabel, "Laptop product", 120) },
            { type: "text" as const, text: formatWhatsAppAmount(o.totalPaise) },
            { type: "text" as const, text: formatWhatsAppPaymentStatusLabel(o.paymentStatus) },
          ],
        },
      ],
    },
  };
}

function parseMetaError(payload: unknown, status: number): string {
  if (payload && typeof payload === "object") {
    const err = (payload as { error?: { message?: unknown; code?: unknown; error_subcode?: unknown; error_data?: { details?: unknown } } }).error;
    if (err) {
      const msg = typeof err.message === "string" ? err.message : `Meta API error (${status})`;
      const code = typeof err.code === "number" ? ` [#${err.code}]` : "";
      const details = typeof err.error_data?.details === "string" ? ` — ${err.error_data.details}` : "";
      return `${msg}${code}${details}`.slice(0, 400);
    }
  }
  return `WhatsApp Cloud API returned HTTP ${status}.`;
}

export async function uploadPdfToWhatsAppMedia(
  pdfBytes: Uint8Array,
  filename: string,
  cfg: WhatsAppCloudConfig,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", "application/pdf");
  const safeFilename = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  form.set("file", new Blob([Uint8Array.from(pdfBytes)], { type: "application/pdf" }), safeFilename);

  const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`;
  const res = await fetcher(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.accessToken}` },
    body: form,
  });
  const json = (await res.json().catch(() => null)) as { id?: string } | null;
  if (!res.ok || !json?.id) {
    throw new Error(parseMetaError(json, res.status));
  }
  return json.id;
}

export async function sendInvoiceGeneratedTemplate(
  args: Parameters<typeof buildInvoiceTemplatePayload>[0],
  cfg: WhatsAppCloudConfig,
  fetcher: typeof fetch = fetch,
): Promise<{ messageId: string }> {
  const body = buildInvoiceTemplatePayload({
    ...args,
    templateName: args.templateName ?? cfg.templateName,
    templateLanguage: args.templateLanguage ?? cfg.templateLanguage,
  });
  const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  const res = await fetcher(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as { messages?: { id?: string }[] } | null;
  const messageId = json?.messages?.[0]?.id;
  if (!res.ok || !messageId) {
    throw new Error(parseMetaError(json, res.status));
  }
  return { messageId };
}

interface StoredInvoiceShape extends Omit<ProductInvoicePdfInput, "issuedAt"> {
  id: string;
  issuedAt?: { toDate?: () => Date } | null;
  whatsappDelivery?: WhatsAppDeliveryState | null;
}

const SENDING_LEASE_MS = 120_000;

export function initialWhatsAppDeliveryState(
  recipientPhone: string | null,
  cfg: WhatsAppCloudConfig = whatsappCloudConfig(),
): WhatsAppDeliveryState {
  return {
    status: cfg.configured ? "sending" : "not_configured",
    templateName: cfg.templateName,
    templateLanguage: cfg.templateLanguage,
    recipientPhone,
    messageId: null,
    mediaId: null,
    attempts: 0,
    lastAttemptAtMs: null,
    sentAtMs: null,
    deliveredAtMs: null,
    readAtMs: null,
    lastError: cfg.configured
      ? null
      : `WhatsApp Cloud API not configured (missing ${cfg.missing.join(", ")}).`,
  };
}

/**
 * Generates PDF (if not passed), uploads it directly to Meta WhatsApp Media API, and sends
 * the `invoice_generated` template with the PDF document header.
 *
 * Guarantees:
 *  - Duplicate prevention via an atomic Firestore transaction lease on `productInvoices/{id}`.
 *  - Never throws out of automatic delivery so invoice/sale saves always succeed.
 */
export async function deliverInvoiceWhatsApp(
  opts: {
    invoiceId: string;
    pdfBytes?: Uint8Array | null;
    actor?: Actor;
    requestId?: string;
    fetcher?: typeof fetch;
    env?: NodeJS.ProcessEnv;
  },
): Promise<WhatsAppDeliveryState> {
  const cfg = whatsappCloudConfig(opts.env);
  const fetcher = opts.fetcher ?? fetch;
  const ref = db().collection("productInvoices").doc(opts.invoiceId);
  const nowMs = Date.now();

  type ClaimResult =
    | { action: "skip"; state: WhatsAppDeliveryState }
    | { action: "not_configured" | "invalid_phone"; state: WhatsAppDeliveryState }
    | { action: "send"; doc: StoredInvoiceShape; to: string; state: WhatsAppDeliveryState };

  const claim = await db().runTransaction<ClaimResult>(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Invoice");
    const d = snap.data() as StoredInvoiceShape;
    const prev = d.whatsappDelivery ?? null;

    if (d.status === "cancelled") {
      throw new AppError("BUSINESS_RULE", "Cancelled invoices cannot be sent on WhatsApp.", { expose: true });
    }

    if (prev && (prev.status === "sent" || prev.status === "delivered" || prev.status === "read")) {
      return { action: "skip", state: prev };
    }
    if (prev && prev.status === "sending" && prev.lastAttemptAtMs && nowMs - prev.lastAttemptAtMs < SENDING_LEASE_MS) {
      return { action: "skip", state: prev };
    }

    const to = formatWhatsAppPhoneDigits(d.customerPhone);
    const attempts = prev?.attempts ?? 0;

    if (!cfg.configured) {
      const state: WhatsAppDeliveryState = {
        status: "not_configured",
        templateName: cfg.templateName,
        templateLanguage: cfg.templateLanguage,
        recipientPhone: to,
        messageId: null,
        mediaId: null,
        attempts,
        lastAttemptAtMs: nowMs,
        sentAtMs: null,
        deliveredAtMs: null,
        readAtMs: null,
        lastError: `WhatsApp Cloud API not configured (missing ${cfg.missing.join(", ")}).`,
      };
      tx.update(ref, { whatsappDelivery: state, updatedAt: FieldValue.serverTimestamp() });
      return { action: "not_configured", state };
    }

    if (!to) {
      const state: WhatsAppDeliveryState = {
        status: "failed",
        templateName: cfg.templateName,
        templateLanguage: cfg.templateLanguage,
        recipientPhone: null,
        messageId: null,
        mediaId: null,
        attempts: attempts + 1,
        lastAttemptAtMs: nowMs,
        sentAtMs: null,
        deliveredAtMs: null,
        readAtMs: null,
        lastError: "Customer mobile number is not valid for WhatsApp delivery.",
      };
      tx.update(ref, { whatsappDelivery: state, updatedAt: FieldValue.serverTimestamp() });
      return { action: "invalid_phone", state };
    }

    const sending: WhatsAppDeliveryState = {
      status: "sending",
      templateName: cfg.templateName,
      templateLanguage: cfg.templateLanguage,
      recipientPhone: to,
      messageId: prev?.messageId ?? null,
      mediaId: prev?.mediaId ?? null,
      attempts: attempts + 1,
      lastAttemptAtMs: nowMs,
      sentAtMs: null,
      deliveredAtMs: null,
      readAtMs: null,
      lastError: null,
    };
    tx.update(ref, { whatsappDelivery: sending, updatedAt: FieldValue.serverTimestamp() });
    return { action: "send", doc: d, to, state: sending };
  });

  if (claim.action !== "send") return claim.state;

  const { doc: d, to, state } = claim;
  const filename = `${d.code}.pdf`;
  const actor = opts.actor ?? SYSTEM_ACTOR;

  try {
    const bytes =
      opts.pdfBytes && opts.pdfBytes.byteLength > 0
        ? opts.pdfBytes
        : await renderProductInvoicePdf({
            ...d,
            issuedAt: d.issuedAt?.toDate?.() ?? new Date(),
          });

    const mediaId = await uploadPdfToWhatsAppMedia(bytes, filename, cfg, fetcher);
    const { messageId } = await sendInvoiceGeneratedTemplate(
      {
        to,
        mediaId,
        filename,
        customerName: d.customerName,
        invoiceNumber: d.code,
        productLabel: formatWhatsAppProductLabel(d.items),
        totalPaise: d.totalPaise,
        paymentStatus: d.paymentStatus,
        templateName: cfg.templateName,
        templateLanguage: cfg.templateLanguage,
      },
      cfg,
      fetcher,
    );

    const sentState: WhatsAppDeliveryState = {
      ...state,
      status: "sent",
      mediaId,
      messageId,
      sentAtMs: Date.now(),
      lastError: null,
    };

    await ref.update({ whatsappDelivery: sentState, updatedAt: FieldValue.serverTimestamp() });
    await writeAuditNow({
      action: "invoice.whatsapp_sent",
      actor,
      targetType: "productInvoice",
      targetId: d.id,
      summary: `WhatsApp PDF sent for ${d.code} (${cfg.templateName})`,
      after: { messageId, mediaId, to },
      requestId: opts.requestId ?? "whatsapp",
    }).catch(() => undefined);
    return sentState;
  } catch (err) {
    const reason = (err instanceof Error ? err.message : "Failed to send invoice PDF via WhatsApp.").slice(0, 400);
    const failedState: WhatsAppDeliveryState = {
      ...state,
      status: "failed",
      lastAttemptAtMs: Date.now(),
      lastError: reason,
    };
    await ref.update({ whatsappDelivery: failedState, updatedAt: FieldValue.serverTimestamp() }).catch(() => undefined);
    await writeAuditNow({
      action: "invoice.whatsapp_failed",
      actor,
      targetType: "productInvoice",
      targetId: d.id,
      summary: `WhatsApp PDF failed for ${d.code}: ${reason}`,
      after: { error: reason, attempts: failedState.attempts },
      requestId: opts.requestId ?? "whatsapp",
    }).catch(() => undefined);
    return failedState;
  }
}

export function verifyWhatsAppWebhookSignature(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!appSecret || !signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signatureHeader, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

const STATUS_RANK: Record<WhatsAppDeliveryStatus, number> = {
  not_configured: 0,
  failed: 1,
  sending: 1,
  sent: 2,
  delivered: 3,
  read: 4,
};

export async function processWhatsAppWebhookPayload(payload: unknown): Promise<{ updated: number }> {
  if (!payload || typeof payload !== "object") return { updated: 0 };
  const entries = (payload as { entry?: unknown[] }).entry;
  if (!Array.isArray(entries)) return { updated: 0 };

  let updated = 0;
  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const statuses = (change as { value?: { statuses?: unknown[] } }).value?.statuses;
      if (!Array.isArray(statuses)) continue;
      for (const st of statuses) {
        const rec = st as { id?: string; status?: string; timestamp?: string; errors?: { title?: string; message?: string; code?: number }[] };
        if (!rec.id || !rec.status) continue;
        const nextStatus =
          rec.status === "sent" || rec.status === "delivered" || rec.status === "read" || rec.status === "failed"
            ? (rec.status as WhatsAppDeliveryStatus)
            : null;
        if (!nextStatus) continue;

        const snap = await db().collection("productInvoices").where("whatsappDelivery.messageId", "==", rec.id).limit(1).get();
        if (snap.empty) continue;
        const docSnap = snap.docs[0]!;
        const cur = docSnap.get("whatsappDelivery") as WhatsAppDeliveryState | undefined;
        if (!cur) continue;

        const tsMs = rec.timestamp && /^\d+$/.test(rec.timestamp) ? Number(rec.timestamp) * 1000 : Date.now();
        const errText =
          nextStatus === "failed"
            ? (rec.errors?.[0]?.message ?? rec.errors?.[0]?.title ?? "Delivery failed by WhatsApp").slice(0, 400)
            : cur.lastError;

        if (nextStatus !== "failed" && STATUS_RANK[cur.status] > STATUS_RANK[nextStatus]) continue;

        const patch: WhatsAppDeliveryState = {
          ...cur,
          status: nextStatus === "failed" && STATUS_RANK[cur.status] >= 3 ? cur.status : nextStatus,
          lastError: nextStatus === "failed" ? errText : null,
          deliveredAtMs: nextStatus === "delivered" ? tsMs : cur.deliveredAtMs,
          readAtMs: nextStatus === "read" ? tsMs : cur.readAtMs,
        };
        await docSnap.ref.update({ whatsappDelivery: patch, updatedAt: FieldValue.serverTimestamp() });
        updated++;
      }
    }
  }
  return { updated };
}
