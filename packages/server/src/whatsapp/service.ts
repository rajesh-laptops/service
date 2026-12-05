import { detectConsentKeyword, isServiceWindowOpen, shouldApplyMessageStatus } from "@lsc/business-rules";
import { COLLECTIONS, type Locale, type NotificationEvent, type WhatsAppMessageStatus } from "@lsc/constants";
import type { Actor, WhatsAppConversationDoc, WhatsAppMessageDoc, WhatsAppTemplateDoc } from "@lsc/shared-types";
import { conversationActionSchema, optOutSchema, retryWhatsAppSchema, sendWhatsAppSchema, whatsappTemplateSchema, type z } from "@lsc/validation";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { writeAuditNow } from "../audit";
import { actorOf, SYSTEM_ACTOR, type CommandContext } from "../context";
import { deterministicId, publicSiteBaseUrl, sha256 } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { readWhatsAppConfig, isSendConfigured, whatsappPublicStatus } from "./config";
import { DEFAULT_TEMPLATES, META_LANGUAGE_CODE, defaultMetaName, sampleValueFor } from "./defaults";
import { getWhatsAppProvider, isProviderOverridden, type SendResult } from "./provider";

const conversations = () => db().collection(COLLECTIONS.whatsappConversations);
const messages = () => db().collection(COLLECTIONS.whatsappMessages);
const templates = () => db().collection(COLLECTIONS.whatsappTemplates);
const webhookStateRef = () => db().collection(COLLECTIONS.businessSettings).doc("whatsappWebhook");
const autoSetupStateRef = () => db().collection(COLLECTIONS.businessSettings).doc("whatsappAutoSetup");

export const conversationIdFor = (phone: string) => phone.replace(/\D/g, "");

export function canSend(): boolean {
  return isSendConfigured() || isProviderOverridden();
}

async function ensureConversation(phone: string, customerHint?: { id: string; name: string } | null) {
  const id = conversationIdFor(phone);
  const ref = conversations().doc(id);
  const snap = await ref.get();
  if (snap.exists) return { ref, conv: snap.data() as WhatsAppConversationDoc };
  let customer = customerHint ?? null;
  if (!customer) {
    const q = await db().collection(COLLECTIONS.customerProfiles).where("phone", "==", phone).limit(1).get();
    if (!q.empty) customer = { id: q.docs[0]!.id, name: q.docs[0]!.get("name") as string };
  }
  const conv = {
    id,
    phone,
    customerId: customer?.id ?? null,
    customerName: customer?.name ?? null,
    lastMessageAt: null,
    lastMessagePreview: null,
    lastInboundAt: null,
    unreadCount: 0,
    status: "open" as const,
    assignedTo: null,
    optedOut: false,
    serviceIds: [],
    createdAt: FieldValue.serverTimestamp(),
  };
  await ref.set(conv, { merge: true });
  return { ref, conv: conv as unknown as WhatsAppConversationDoc };
}

interface OutboundSpec {
  phone: string;
  kind: "template" | "text";
  template?: WhatsAppTemplateDoc;
  params?: string[];
  text?: string;
  serviceId?: string | null;
  event?: NotificationEvent | null;
  sentBy: Actor | null;
  customer?: { id: string; name: string } | null;
  messageId?: string;
}

function renderTemplate(body: string, params: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, n: string) => params[Number(n) - 1] ?? "");
}

/** Send through the Cloud API and record the real outcome. Never reports success without a Meta message id. */
export async function sendAndRecord(spec: OutboundSpec): Promise<{ messageId: string; result: SendResult }> {
  const { ref: convRef } = await ensureConversation(spec.phone, spec.customer);
  const msgRef = spec.messageId ? messages().doc(spec.messageId) : messages().doc();
  const body = spec.kind === "template" ? renderTemplate(spec.template!.body, spec.params ?? []) : (spec.text ?? "");
  const isNew = spec.messageId ? !(await msgRef.get()).exists : true;
  await msgRef.set(
    {
      id: msgRef.id,
      conversationId: convRef.id,
      direction: "outbound",
      to: spec.phone,
      from: null,
      kind: spec.kind,
      templateId: spec.template?.id ?? null,
      templateName: spec.template?.metaName ?? null,
      language: spec.template?.language ?? null,
      templateParams: spec.params ?? [],
      body,
      status: "queued",
      waMessageId: null,
      error: null,
      attempts: FieldValue.increment(1),
      serviceId: spec.serviceId ?? null,
      event: spec.event ?? null,
      sentBy: spec.sentBy,
      createdAt: isNew ? FieldValue.serverTimestamp() : undefined,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  const provider = getWhatsAppProvider();
  const result =
    spec.kind === "template"
      ? await provider.sendTemplate(spec.phone, spec.template!.metaName, META_LANGUAGE_CODE[spec.template!.language], spec.params ?? [])
      : await provider.sendText(spec.phone, body);
  await msgRef.update(
    result.ok
      ? { status: "sent", waMessageId: result.waMessageId, error: null, updatedAt: FieldValue.serverTimestamp() }
      : { status: "failed", error: { code: result.error!.code, message: result.error!.message, retryable: result.error!.retryable }, updatedAt: FieldValue.serverTimestamp() },
  );
  await convRef.update({
    lastMessageAt: FieldValue.serverTimestamp(),
    lastMessagePreview: body.slice(0, 120),
    ...(spec.serviceId ? { serviceIds: FieldValue.arrayUnion(spec.serviceId) } : {}),
  });
  return { messageId: msgRef.id, result };
}

/* ============================== templates ================================ */

/**
 * Select the first enabled, Meta-approved template across ordered locale buckets
 * (e.g. customer preferred locale first, then English fallback). Never returns an
 * unapproved or disabled template.
 */
export function selectApprovedTemplate(groups: WhatsAppTemplateDoc[][]): WhatsAppTemplateDoc | null {
  for (const docs of groups) {
    const approved = docs.find((d) => d.approvalStatus === "APPROVED" && d.enabled);
    if (approved) return approved;
  }
  return null;
}

export async function findTemplate(event: NotificationEvent, locale: Locale): Promise<WhatsAppTemplateDoc | null> {
  const langs: Locale[] = locale === "en" ? ["en"] : [locale, "en"];
  const groups: WhatsAppTemplateDoc[][] = [];
  for (const lang of langs) {
    const q = await templates().where("event", "==", event).where("language", "==", lang).limit(10).get();
    groups.push(q.docs.map((d) => ({ ...(d.data() as WhatsAppTemplateDoc), id: d.id })));
  }
  return selectApprovedTemplate(groups);
}

export async function upsertWhatsAppTemplate(ctx: CommandContext, input: z.output<typeof whatsappTemplateSchema>) {
  const { templateId, ...data } = input;
  const ref = templateId ? templates().doc(templateId) : templates().doc(`${data.metaName}_${data.language}`);
  const snap = await ref.get();
  // Approval status can only come from Meta (sync) unless the provider is not configured at all.
  const approvalStatus = snap.exists ? (snap.get("approvalStatus") as string) : "NOT_SUBMITTED";
  await ref.set(
    { id: ref.id, ...data, header: data.header ?? null, footer: data.footer ?? null, event: data.event ?? null, approvalStatus: data.approvalStatus === "DISABLED" ? "DISABLED" : approvalStatus, updatedAt: FieldValue.serverTimestamp(), ...(snap.exists ? {} : { createdAt: FieldValue.serverTimestamp() }) },
    { merge: true },
  );
  await writeAuditNow({ action: "whatsapp.template_upsert", actor: actorOf(ctx), targetType: "whatsappTemplate", targetId: ref.id, summary: `${data.metaName} (${data.language})`, requestId: ctx.requestId });
  return { templateId: ref.id };
}

export async function installDefaultTemplates(ctx: CommandContext) {
  const batch = db().batch();
  let created = 0;
  for (const t of DEFAULT_TEMPLATES) {
    for (const language of ["en", "te", "hi"] as const) {
      const metaName = defaultMetaName(t.event);
      const ref = templates().doc(`${metaName}_${language}`);
      if ((await ref.get()).exists) continue;
      batch.set(ref, {
        id: ref.id,
        name: `${t.event.replace(/_/g, " ")} (${language})`,
        metaName,
        event: t.event,
        language,
        category: "UTILITY",
        header: null,
        body: t.body[language],
        footer: null,
        variables: t.variables,
        approvalStatus: "NOT_SUBMITTED",
        enabled: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      created++;
    }
  }
  await batch.commit();
  await writeAuditNow({ action: "whatsapp.templates_installed", actor: actorOf(ctx), targetType: "whatsappTemplate", targetId: null, summary: `${created} default templates installed`, requestId: ctx.requestId });
  return { created };
}

/** Pull real approval status from Meta WhatsApp Manager. */
export async function syncWhatsAppTemplates(ctx: CommandContext) {
  if (!canSend()) throw new AppError("NOT_CONFIGURED", "WhatsApp Cloud API credentials are not configured on the server.");
  const remote = await getWhatsAppProvider().listTemplates();
  const local = await templates().get();
  let updated = 0;
  const batch = db().batch();
  for (const d of local.docs) {
    const t = d.data() as WhatsAppTemplateDoc;
    const match = remote.find((r) => r.name === t.metaName && r.language.split("_")[0] === META_LANGUAGE_CODE[t.language]);
    const status = match ? match.status.toUpperCase() : "NOT_SUBMITTED";
    const normalized = ["APPROVED", "PENDING", "REJECTED", "PAUSED", "DISABLED"].includes(status) ? status : "PENDING";
    if (normalized !== t.approvalStatus) {
      batch.update(d.ref, { approvalStatus: normalized, updatedAt: FieldValue.serverTimestamp() });
      updated++;
    }
  }
  await batch.commit();
  await writeAuditNow({ action: "whatsapp.templates_synced", actor: actorOf(ctx), targetType: "whatsappTemplate", targetId: null, summary: `${updated} templates updated from Meta`, requestId: ctx.requestId });
  return { remote: remote.length, updated };
}

export interface WhatsAppAutoSetupResult {
  installed: number;
  refreshed: number;
  submitted: number;
  alreadyInMeta: number;
  failed: { template: string; error: string }[];
  /** "connected" | "already_verified" | "skipped" (no META_APP_ID) | error text */
  webhook: string;
  approved: number;
  pending: number;
  rejected: number;
  total: number;
}

/**
 * One-step, hands-off WhatsApp setup (safe to run any number of times):
 *  1. install the built-in templates locally (and refresh any not yet submitted to Meta),
 *  2. submit every NOT_SUBMITTED template to Meta WhatsApp Manager as UTILITY, with sample values,
 *  3. pull the real approval status back from Meta.
 * Messages start going out automatically as soon as Meta approves each template.
 */
export async function autoSetupWhatsApp(ctx: CommandContext | null): Promise<WhatsAppAutoSetupResult> {
  if (!canSend()) throw new AppError("NOT_CONFIGURED", "Add the WhatsApp settings (META_WHATSAPP_*) in Vercel first, then redeploy.");
  const actor = ctx ? actorOf(ctx) : SYSTEM_ACTOR;
  const provider = getWhatsAppProvider();

  // 1. Install / refresh built-in templates locally.
  let installed = 0;
  let refreshed = 0;
  const batch = db().batch();
  for (const t of DEFAULT_TEMPLATES) {
    for (const language of ["en", "te", "hi"] as const) {
      const metaName = defaultMetaName(t.event);
      const ref = templates().doc(`${metaName}_${language}`);
      const snap = await ref.get();
      const content = { body: t.body[language], variables: t.variables, category: "UTILITY" };
      if (!snap.exists) {
        batch.set(ref, { id: ref.id, name: `${t.event.replace(/_/g, " ")} (${language})`, metaName, event: t.event, language, header: null, footer: null, approvalStatus: "NOT_SUBMITTED", enabled: true, ...content, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        installed++;
      } else if (snap.get("approvalStatus") === "NOT_SUBMITTED" && (snap.get("body") !== content.body || JSON.stringify(snap.get("variables")) !== JSON.stringify(content.variables))) {
        // Not yet in Meta: keep it in step with the latest built-in wording.
        batch.update(ref, { ...content, updatedAt: FieldValue.serverTimestamp() });
        refreshed++;
      }
    }
  }
  if (installed || refreshed) await batch.commit();

  // 2. Submit everything Meta has not seen yet.
  const local = await templates().get();
  let submitted = 0;
  let alreadyInMeta = 0;
  const failed: WhatsAppAutoSetupResult["failed"] = [];
  for (const d of local.docs) {
    const t = d.data() as WhatsAppTemplateDoc;
    if (t.approvalStatus !== "NOT_SUBMITTED" || t.enabled === false) continue;
    const r = await provider.createTemplate({
      name: t.metaName,
      languageCode: META_LANGUAGE_CODE[t.language],
      category: "UTILITY",
      body: t.body,
      examples: t.variables.map(sampleValueFor),
    });
    if (r.ok) {
      submitted++;
      await d.ref.update({ approvalStatus: "PENDING", lastSubmitError: null, submittedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    } else if (r.alreadyExists) {
      alreadyInMeta++;
      await d.ref.update({ approvalStatus: "PENDING", lastSubmitError: null, updatedAt: FieldValue.serverTimestamp() });
    } else {
      failed.push({ template: `${t.metaName} (${t.language})`, error: r.error ?? "Unknown error" });
      await d.ref.update({ lastSubmitError: (r.error ?? "Unknown error").slice(0, 500), updatedAt: FieldValue.serverTimestamp() });
    }
  }

  // 3. Pull real approval status back from Meta.
  const remote = await provider.listTemplates();
  const after = await templates().get();
  const counts = { approved: 0, pending: 0, rejected: 0 };
  const sync = db().batch();
  let syncWrites = 0;
  for (const d of after.docs) {
    const t = d.data() as WhatsAppTemplateDoc;
    const match = remote.find((r) => r.name === t.metaName && r.language.split("_")[0] === META_LANGUAGE_CODE[t.language]);
    let status = t.approvalStatus;
    if (match) {
      const s = match.status.toUpperCase();
      status = (["APPROVED", "PENDING", "REJECTED", "PAUSED", "DISABLED"].includes(s) ? s : "PENDING") as typeof status;
    }
    if (status !== t.approvalStatus) {
      sync.update(d.ref, { approvalStatus: status, updatedAt: FieldValue.serverTimestamp() });
      syncWrites++;
    }
    if (status === "APPROVED") counts.approved++;
    else if (status === "REJECTED") counts.rejected++;
    else if (status === "PENDING") counts.pending++;
  }
  if (syncWrites) await sync.commit();

  // 4. Webhook: register the callback with Meta automatically when META_APP_ID is set.
  let webhook = "skipped";
  const hook = await webhookStateRef().get();
  if (hook.get("verified")) webhook = "already_verified";
  else if (readWhatsAppConfig().appId) {
    const r = await provider.connectWebhook(`${publicSiteBaseUrl()}/api/whatsapp/webhook`);
    webhook = r.ok ? "connected" : (r.error ?? "failed").slice(0, 300);
  }

  const result: WhatsAppAutoSetupResult = { installed, refreshed, submitted, alreadyInMeta, failed, webhook, ...counts, total: after.size };
  await autoSetupStateRef().set({ lastRunAt: FieldValue.serverTimestamp(), lastResult: { ...result, failed: failed.slice(0, 20) } }, { merge: true });
  await writeAuditNow({
    action: "whatsapp.auto_setup",
    actor,
    targetType: "whatsappTemplate",
    targetId: null,
    summary: `${submitted} submitted, ${counts.approved}/${after.size} approved, ${failed.length} failed`,
    requestId: ctx?.requestId ?? "system",
  });
  return result;
}

const AUTO_SETUP_MIN_INTERVAL_MS = 10 * 60_000;

/**
 * Background self-setup: runs autoSetupWhatsApp at most every 10 minutes. Called by the daily
 * sweep and whenever a message is skipped because its template is missing or not approved yet,
 * so the admin never has to create templates by hand.
 */
export async function autoSetupWhatsAppIfDue(): Promise<WhatsAppAutoSetupResult | null> {
  if (!canSend()) return null;
  const ref = autoSetupStateRef();
  const claimed = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const last = (snap.get("lastAttemptAt") as Timestamp | undefined)?.toMillis() ?? 0;
    if (Date.now() - last < AUTO_SETUP_MIN_INTERVAL_MS) return false;
    tx.set(ref, { lastAttemptAt: Timestamp.now() }, { merge: true });
    return true;
  });
  if (!claimed) return null;
  try {
    return await autoSetupWhatsApp(null);
  } catch {
    return null;
  }
}

/* =========================== inbox commands ============================== */

export async function sendWhatsAppMessage(ctx: CommandContext, input: z.output<typeof sendWhatsAppSchema>) {
  if (!canSend()) throw new AppError("NOT_CONFIGURED", "WhatsApp Cloud API is not configured. Add the Meta credentials on the server.");
  const convSnap = await conversations().doc(input.conversationId).get();
  if (!convSnap.exists) throw notFound("Conversation");
  const conv = convSnap.data() as WhatsAppConversationDoc;
  if (conv.optedOut) throw new AppError("BUSINESS_RULE", "This customer opted out of WhatsApp messages.", { rule: "OPTED_OUT" });
  const msgId = deterministicId("wa-send", ctx.caller!.uid, input.clientRequestId);
  if ((await messages().doc(msgId).get()).exists) return { messageId: msgId, duplicate: true };
  let spec: OutboundSpec;
  if (input.templateId) {
    const t = await templates().doc(input.templateId).get();
    if (!t.exists) throw notFound("Template");
    const template = { ...(t.data() as WhatsAppTemplateDoc), id: t.id };
    if (template.approvalStatus !== "APPROVED" || !template.enabled) throw new AppError("BUSINESS_RULE", "Only enabled, Meta-approved templates can be sent.", { rule: "TEMPLATE_NOT_APPROVED" });
    if (input.variables.length !== template.variables.length) throw new AppError("VALIDATION_FAILED", `This template needs ${template.variables.length} values.`);
    spec = { phone: conv.phone, kind: "template", template, params: input.variables, sentBy: actorOf(ctx), messageId: msgId };
  } else {
    const last = conv.lastInboundAt ? (conv.lastInboundAt as unknown as Timestamp).toDate() : null;
    if (!isServiceWindowOpen(last)) throw new AppError("BUSINESS_RULE", "The 24-hour customer service window is closed. Use an approved template.", { rule: "WINDOW_CLOSED" });
    spec = { phone: conv.phone, kind: "text", text: input.text!, sentBy: actorOf(ctx), messageId: msgId };
  }
  const { result } = await sendAndRecord(spec);
  await writeAuditNow({ action: "whatsapp.send", actor: actorOf(ctx), targetType: "whatsappConversation", targetId: conv.id, summary: `${spec.kind} message ${result.ok ? "sent" : "failed"}`, requestId: ctx.requestId });
  if (!result.ok) throw new AppError("BUSINESS_RULE", `WhatsApp rejected the message: ${result.error!.message}`, { rule: result.error!.code });
  await conversations().doc(conv.id).update({ unreadCount: 0 });
  return { messageId: msgId, duplicate: false };
}

export async function retryWhatsAppMessage(ctx: CommandContext, input: z.output<typeof retryWhatsAppSchema>) {
  if (!canSend()) throw new AppError("NOT_CONFIGURED", "WhatsApp Cloud API is not configured.");
  const snap = await messages().doc(input.messageId).get();
  if (!snap.exists) throw notFound("Message");
  const m = snap.data() as WhatsAppMessageDoc & { templateParams?: string[] };
  if (m.direction !== "outbound" || m.status !== "failed") throw new AppError("BUSINESS_RULE", "Only failed outbound messages can be retried.", { rule: "NOT_RETRYABLE" });
  if ((m.attempts ?? 0) >= 5) throw new AppError("BUSINESS_RULE", "This message reached the retry limit.", { rule: "RETRY_LIMIT" });
  const conv = (await conversations().doc(m.conversationId).get()).data() as WhatsAppConversationDoc | undefined;
  if (conv?.optedOut) throw new AppError("BUSINESS_RULE", "This customer opted out.", { rule: "OPTED_OUT" });
  let spec: OutboundSpec;
  if (m.kind === "template" && m.templateId) {
    const t = await templates().doc(m.templateId).get();
    if (!t.exists || t.get("approvalStatus") !== "APPROVED") throw new AppError("BUSINESS_RULE", "The template is no longer approved.", { rule: "TEMPLATE_NOT_APPROVED" });
    spec = { phone: m.to!, kind: "template", template: { ...(t.data() as WhatsAppTemplateDoc), id: t.id }, params: m.templateParams ?? [], sentBy: actorOf(ctx), messageId: m.id, serviceId: m.serviceId, event: m.event };
  } else {
    const last = conv?.lastInboundAt ? (conv.lastInboundAt as unknown as Timestamp).toDate() : null;
    if (!isServiceWindowOpen(last)) throw new AppError("BUSINESS_RULE", "The 24-hour window is closed; send an approved template instead.", { rule: "WINDOW_CLOSED" });
    spec = { phone: m.to!, kind: "text", text: m.body, sentBy: actorOf(ctx), messageId: m.id };
  }
  const { result } = await sendAndRecord(spec);
  return { messageId: m.id, status: result.ok ? "sent" : "failed", error: result.error?.message ?? null };
}

export async function conversationAction(ctx: CommandContext, input: z.output<typeof conversationActionSchema>) {
  const ref = conversations().doc(input.conversationId);
  const snap = await ref.get();
  if (!snap.exists) throw notFound("Conversation");
  const actor = actorOf(ctx);
  switch (input.action) {
    case "assign":
      if (input.assigneeUid) {
        const u = await db().collection(COLLECTIONS.users).doc(input.assigneeUid).get();
        if (!u.exists || !["admin", "staff"].includes(u.get("role") as string)) throw new AppError("VALIDATION_FAILED", "Select a staff member.");
      }
      await ref.update({ assignedTo: input.assigneeUid ?? null });
      break;
    case "resolve":
      await ref.update({ status: "resolved", unreadCount: 0 });
      break;
    case "reopen":
      await ref.update({ status: "open" });
      break;
    case "mark_read":
      await ref.update({ unreadCount: 0 });
      break;
    case "note": {
      if (!input.note) throw new AppError("VALIDATION_FAILED", "Note is required.");
      const n = ref.collection("notes").doc();
      await n.set({ id: n.id, note: input.note, actor, at: FieldValue.serverTimestamp() });
      break;
    }
  }
  return { conversationId: input.conversationId, action: input.action };
}

/** Manual opt-out/opt-in by an admin (e.g. a customer asked in person). */
export async function handleWhatsAppOptOut(ctx: CommandContext, input: z.output<typeof optOutSchema>) {
  await applyConsent(input.phone, input.action, input.source ?? "admin", actorOf(ctx));
  return { phone: input.phone, action: input.action };
}

async function applyConsent(phone: string, action: "opt_out" | "opt_in", source: string, actor: Actor) {
  const { ref } = await ensureConversation(phone);
  await ref.update({ optedOut: action === "opt_out" });
  const q = await db().collection(COLLECTIONS.customerProfiles).where("phone", "==", phone).limit(1).get();
  if (!q.empty) {
    await q.docs[0]!.ref.update({
      "whatsapp.consent": action === "opt_out" ? "revoked" : "granted",
      "whatsapp.optedOut": action === "opt_out",
      "whatsapp.source": source,
      "whatsapp.updatedAt": FieldValue.serverTimestamp(),
    });
  }
  await writeAuditNow({ action: `whatsapp.${action}`, actor, targetType: "customerConsent", targetId: phone, summary: `${action === "opt_out" ? "Opted out" : "Opted in"} via ${source}` });
}

export async function getWhatsAppStatus() {
  const [state, setup] = await Promise.all([webhookStateRef().get(), autoSetupStateRef().get()]);
  const tpl = await templates().get();
  const approved = tpl.docs.filter((d) => d.get("approvalStatus") === "APPROVED" && d.get("enabled")).length;
  const status = whatsappPublicStatus();
  return {
    ...status,
    state: status.configured ? (state.get("verified") ? "connected" : "disconnected") : "not_configured",
    webhook: { verified: !!state.get("verified"), verifiedAt: state.get("verifiedAt")?.toDate?.().toISOString() ?? null, lastEventAt: state.get("lastEventAt")?.toDate?.().toISOString() ?? null },
    templates: {
      total: tpl.size,
      approved,
      pending: tpl.docs.filter((d) => d.get("approvalStatus") === "PENDING").length,
      rejected: tpl.docs.filter((d) => d.get("approvalStatus") === "REJECTED").length,
      notSubmitted: tpl.docs.filter((d) => d.get("approvalStatus") === "NOT_SUBMITTED").length,
    },
    autoSetup: { lastRunAt: setup.get("lastRunAt")?.toDate?.().toISOString() ?? null, webhook: (setup.get("lastResult.webhook") as string | undefined) ?? null, failed: (setup.get("lastResult.failed") as { template: string; error: string }[] | undefined) ?? [] },
    checkedAt: new Date().toISOString(),
  };
}

/* ================================ webhook ================================= */

export async function markWebhookVerified(): Promise<void> {
  await webhookStateRef().set({ verified: true, verifiedAt: FieldValue.serverTimestamp() }, { merge: true });
}

interface WebhookPayload {
  object?: string;
  entry?: {
    id?: string;
    changes?: {
      field?: string;
      value?: {
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: { from: string; id: string; timestamp?: string; type: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } } }[];
        statuses?: { id: string; status: string; timestamp?: string; recipient_id?: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] }[];
      };
    }[];
  }[];
}

/** Claim an event id exactly once (webhooks are retried by Meta). */
async function claimEvent(key: string, payload: Record<string, unknown>): Promise<boolean> {
  try {
    await db().collection(COLLECTIONS.whatsappWebhookEvents).doc(sha256(key).slice(0, 40)).create({ key, ...payload, receivedAt: FieldValue.serverTimestamp() });
    return true;
  } catch (e) {
    if ((e as { code?: number }).code === 6) return false; // ALREADY_EXISTS
    throw e;
  }
}

/**
 * Process a signature-verified webhook body. Idempotent per message id / status transition, so
 * Meta retries never duplicate messages. Status updates only move forward.
 */
export async function processWhatsAppWebhook(payload: WebhookPayload): Promise<{ messages: number; statuses: number; duplicates: number }> {
  if (payload.object !== "whatsapp_business_account") throw new AppError("VALIDATION_FAILED", "Unsupported webhook object.");
  let nMessages = 0;
  let nStatuses = 0;
  let duplicates = 0;
  await webhookStateRef().set({ lastEventAt: FieldValue.serverTimestamp() }, { merge: true });
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const names = new Map((value.contacts ?? []).map((c) => [c.wa_id, c.profile?.name ?? null]));
      for (const m of value.messages ?? []) {
        if (!(await claimEvent(`msg:${m.id}`, { type: "message", waMessageId: m.id }))) {
          duplicates++;
          continue;
        }
        const phone = `+${m.from.replace(/\D/g, "")}`;
        const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type}]`;
        const { ref: convRef, conv } = await ensureConversation(phone);
        const msgRef = messages().doc();
        await msgRef.set({
          id: msgRef.id,
          conversationId: convRef.id,
          direction: "inbound",
          to: null,
          from: phone,
          kind: m.type === "text" ? "text" : m.type === "interactive" || m.type === "button" ? "interactive" : "media",
          templateId: null,
          templateName: null,
          language: null,
          body: text.slice(0, 4096),
          status: "received" as WhatsAppMessageStatus,
          waMessageId: m.id,
          error: null,
          attempts: 0,
          serviceId: null,
          event: null,
          sentBy: null,
          senderName: names.get(m.from) ?? null,
          createdAt: m.timestamp ? Timestamp.fromMillis(Number(m.timestamp) * 1000) : FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        await convRef.update({
          lastInboundAt: FieldValue.serverTimestamp(),
          lastMessageAt: FieldValue.serverTimestamp(),
          lastMessagePreview: text.slice(0, 120),
          unreadCount: FieldValue.increment(1),
          status: "open",
          ...(conv.customerName ? {} : { customerName: names.get(m.from) ?? null }),
        });
        const keyword = detectConsentKeyword(text);
        if (keyword) {
          await applyConsent(phone, keyword, "whatsapp_keyword", SYSTEM_ACTOR);
          if (canSend()) {
            // Inside the 24h window (the customer just wrote to us), so a free-form confirmation is allowed.
            await sendAndRecord({
              phone,
              kind: "text",
              text: keyword === "opt_out" ? "You have been unsubscribed from WhatsApp updates. Reply START to subscribe again." : "You are subscribed to WhatsApp updates again. Reply STOP to unsubscribe.",
              sentBy: SYSTEM_ACTOR,
            }).catch(() => undefined);
          }
        }
        nMessages++;
      }
      for (const s of value.statuses ?? []) {
        if (!(await claimEvent(`st:${s.id}:${s.status}`, { type: "status", waMessageId: s.id, status: s.status }))) {
          duplicates++;
          continue;
        }
        const q = await messages().where("waMessageId", "==", s.id).limit(1).get();
        const doc = q.docs[0];
        if (!doc) continue;
        const current = doc.get("status") as WhatsAppMessageStatus;
        const incoming = s.status as WhatsAppMessageStatus;
        if (!["sent", "delivered", "read", "failed"].includes(incoming) || !shouldApplyMessageStatus(current, incoming)) continue;
        const err = s.errors?.[0];
        await doc.ref.update({
          status: incoming,
          ...(incoming === "failed" ? { error: { code: `META_${err?.code ?? "UNKNOWN"}`, message: err?.error_data?.details ?? err?.message ?? err?.title ?? "Delivery failed", retryable: true } } : {}),
          [`statusTimes.${incoming}`]: s.timestamp ? Timestamp.fromMillis(Number(s.timestamp) * 1000) : FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        nStatuses++;
      }
    }
  }
  return { messages: nMessages, statuses: nStatuses, duplicates };
}

export function getVerifyToken(): string | null {
  return readWhatsAppConfig().verifyToken;
}
export function getAppSecret(): string | null {
  return readWhatsAppConfig().appSecret;
}
