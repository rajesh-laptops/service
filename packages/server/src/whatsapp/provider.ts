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

/** Abstraction over the official Meta WhatsApp Business Cloud API (swappable in tests). */
export interface WhatsAppProvider {
  sendTemplate(to: string, name: string, languageCode: string, bodyParams: string[]): Promise<SendResult>;
  sendText(to: string, body: string): Promise<SendResult>;
  listTemplates(): Promise<MetaTemplateInfo[]>;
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
