import { readWhatsAppConfig, type WhatsAppConfig } from "./config";

export interface SendResult {
  ok: boolean;
  waMessageId?: string;
  error?: { code: string; message: string; retryable: boolean };
}

export interface MetaTemplateInfo {
  name: string;
  language: string;
  status: string;
  category: string;
}

export interface TemplateSubmission {
  name: string;
  languageCode: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  body: string;
  /** One sample value per {{n}} placeholder, in order (required by Meta for review). */
  examples: string[];
}

export interface CreateTemplateResult {
  ok: boolean;
  /** The template already exists in WhatsApp Manager under this name and language. */
  alreadyExists?: boolean;
  status?: string;
  error?: string;
}

/** Abstraction over the official Meta WhatsApp Business Cloud API (swappable in tests). */
export interface WhatsAppProvider {
  sendTemplate(to: string, name: string, languageCode: string, bodyParams: string[]): Promise<SendResult>;
  sendText(to: string, body: string): Promise<SendResult>;
  listTemplates(): Promise<MetaTemplateInfo[]>;
  createTemplate(t: TemplateSubmission): Promise<CreateTemplateResult>;
  /** Register the webhook callback with Meta and subscribe the WhatsApp Business Account to the app. */
  connectWebhook(callbackUrl: string): Promise<{ ok: boolean; error?: string }>;
}

const RETRYABLE_HTTP = new Set([408, 429, 500, 502, 503, 504]);
// Meta error codes that are worth retrying (rate limits, temporary errors).
const RETRYABLE_META = new Set([4, 80007, 130429, 131000, 131016, 131048, 131056, 133004]);

export class MetaCloudProvider implements WhatsAppProvider {
  constructor(private readonly config: WhatsAppConfig = readWhatsAppConfig(), private readonly fetchImpl: typeof fetch = fetch) {}

  private async post(payload: unknown): Promise<SendResult> {
    const { accessToken, phoneNumberId, apiVersion } = this.config;
    if (!accessToken || !phoneNumberId) return { ok: false, error: { code: "NOT_CONFIGURED", message: "WhatsApp Cloud API is not configured.", retryable: false } };
    try {
      const res = await this.fetchImpl(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { code?: number; message?: string; error_data?: { details?: string } } };
      if (res.ok && json.messages?.[0]?.id) return { ok: true, waMessageId: json.messages[0].id };
      const code = json.error?.code;
      return {
        ok: false,
        error: {
          code: code ? `META_${code}` : `HTTP_${res.status}`,
          message: json.error?.error_data?.details ?? json.error?.message ?? `Request failed with status ${res.status}`,
          retryable: RETRYABLE_HTTP.has(res.status) || (code !== undefined && RETRYABLE_META.has(code)),
        },
      };
    } catch (e) {
      return { ok: false, error: { code: "NETWORK", message: (e as Error).message, retryable: true } };
    }
  }

  sendTemplate(to: string, name: string, languageCode: string, bodyParams: string[]) {
    return this.post({
      messaging_product: "whatsapp",
      to: to.replace(/^\+/, ""),
      type: "template",
      template: { name, language: { code: languageCode }, components: bodyParams.length ? [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }] : [] },
    });
  }

  sendText(to: string, body: string) {
    return this.post({ messaging_product: "whatsapp", recipient_type: "individual", to: to.replace(/^\+/, ""), type: "text", text: { preview_url: false, body } });
  }

  async listTemplates(): Promise<MetaTemplateInfo[]> {
    const { accessToken, businessAccountId, apiVersion } = this.config;
    if (!accessToken || !businessAccountId) throw new Error("WhatsApp Business Account is not configured.");
    const out: MetaTemplateInfo[] = [];
    let url: string | null = `https://graph.facebook.com/${apiVersion}/${businessAccountId}/message_templates?fields=name,status,language,category&limit=200`;
    while (url && out.length < 2000) {
      const res = await this.fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000) });
      const json = (await res.json()) as { data?: MetaTemplateInfo[]; paging?: { next?: string }; error?: { message: string } };
      if (!res.ok) throw new Error(json.error?.message ?? `Template sync failed (${res.status})`);
      out.push(...(json.data ?? []));
      url = json.paging?.next ?? null;
    }
    return out;
  }

  async connectWebhook(callbackUrl: string): Promise<{ ok: boolean; error?: string }> {
    const { appId, appSecret, verifyToken, accessToken, businessAccountId, apiVersion } = this.config;
    if (!appId || !appSecret || !verifyToken) return { ok: false, error: "META_APP_ID, META_WHATSAPP_APP_SECRET and META_WHATSAPP_VERIFY_TOKEN are required." };
    if (!accessToken || !businessAccountId) return { ok: false, error: "META_WHATSAPP_ACCESS_TOKEN and META_WHATSAPP_BUSINESS_ACCOUNT_ID are required." };
    const graph = `https://graph.facebook.com/${apiVersion}`;
    const read = async (res: Response) => {
      const j = (await res.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string; error_user_msg?: string } };
      return res.ok && j.success !== false ? null : (j.error?.error_user_msg ?? j.error?.message ?? `Request failed with status ${res.status}`);
    };
    try {
      // 1. App-level webhook (Meta immediately calls GET callbackUrl with hub.challenge to verify it).
      const sub = await this.fetchImpl(`${graph}/${appId}/subscriptions`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ object: "whatsapp_business_account", callback_url: callbackUrl, verify_token: verifyToken, fields: "messages", include_values: "true", access_token: `${appId}|${appSecret}` }),
        signal: AbortSignal.timeout(20_000),
      });
      const subErr = await read(sub);
      if (subErr) return { ok: false, error: subErr };
      // 2. Subscribe this WhatsApp Business Account to the app so its events are delivered.
      const waba = await this.fetchImpl(`${graph}/${businessAccountId}/subscribed_apps`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(20_000),
      });
      const wabaErr = await read(waba);
      return wabaErr ? { ok: false, error: wabaErr } : { ok: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  /** Submit a message template to WhatsApp Manager for Meta's review. */
  async createTemplate(t: TemplateSubmission): Promise<CreateTemplateResult> {
    const { accessToken, businessAccountId, apiVersion } = this.config;
    if (!accessToken || !businessAccountId) return { ok: false, error: "WhatsApp Business Account is not configured." };
    try {
      const res = await this.fetchImpl(`https://graph.facebook.com/${apiVersion}/${businessAccountId}/message_templates`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: t.name,
          language: t.languageCode,
          category: t.category,
          components: [{ type: "BODY", text: t.body, ...(t.examples.length ? { example: { body_text: [t.examples] } } : {}) }],
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; status?: string; error?: { message?: string; error_user_msg?: string; error_subcode?: number } };
      if (res.ok && json.id) return { ok: true, status: json.status ?? "PENDING" };
      const message = json.error?.error_user_msg ?? json.error?.message ?? `Request failed with status ${res.status}`;
      // 2388023/2388024: a template with this name/language already exists (e.g. created by hand earlier).
      if (json.error?.error_subcode === 2388023 || json.error?.error_subcode === 2388024 || /already exists/i.test(message)) {
        return { ok: false, alreadyExists: true, error: message };
      }
      return { ok: false, error: message };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
}

let override: WhatsAppProvider | null = null;
/** Tests inject a fake provider; production always uses the real Meta Cloud API. */
export function setWhatsAppProvider(p: WhatsAppProvider | null): void {
  override = p;
}
export function getWhatsAppProvider(): WhatsAppProvider {
  return override ?? new MetaCloudProvider();
}
export function isProviderOverridden(): boolean {
  return override !== null;
}
