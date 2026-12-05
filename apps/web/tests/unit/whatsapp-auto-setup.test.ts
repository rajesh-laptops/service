import { DEFAULT_TEMPLATES, MetaCloudProvider, sampleValueFor, validateDefaultTemplates } from "@lsc/server";
import { describe, expect, it, vi } from "vitest";

const config = { accessToken: "token", phoneNumberId: "111", businessAccountId: "222", verifyToken: "v", appSecret: "s", apiVersion: "v21.0" } as never;

describe("WhatsApp templates are ready for Meta review", () => {
  it("all built-in templates pass Meta's rules (no variable at start/end, none adjacent, <=1024 chars)", () => {
    const check = validateDefaultTemplates();
    expect(check.issues).toEqual([]);
    expect(check.valid).toBe(true);
  });

  it("every template variable has a realistic sample value for Meta's reviewers", () => {
    const vars = new Set(DEFAULT_TEMPLATES.flatMap((t) => t.variables));
    for (const v of vars) expect(sampleValueFor(v), v).not.toBe("Sample");
  });

  it("the business name is fixed text, not a variable", () => {
    expect(DEFAULT_TEMPLATES.some((t) => t.variables.includes("business_name"))).toBe(false);
    expect(DEFAULT_TEMPLATES.every((t) => t.body.en.endsWith("Rajesh Laptop Repairs") || !/\{\{\d+\}\}\s*$/.test(t.body.en))).toBe(true);
  });
});

describe("MetaCloudProvider.createTemplate", () => {
  it("submits a UTILITY body template with sample values to the WhatsApp Business Account", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "tpl_1", status: "PENDING", category: "UTILITY" }), { status: 200 }));
    const provider = new MetaCloudProvider(config, fetchImpl as never);
    const r = await provider.createTemplate({ name: "lsc_booking_received", languageCode: "en", category: "UTILITY", body: "Hi {{1}}, booked. – Rajesh Laptop Repairs", examples: ["Ravi"] });
    expect(r).toEqual({ ok: true, status: "PENDING" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://graph.facebook.com/v21.0/222/message_templates");
    expect(init.headers.Authorization).toBe("Bearer token");
    expect(JSON.parse(init.body)).toEqual({
      name: "lsc_booking_received",
      language: "en",
      category: "UTILITY",
      components: [{ type: "BODY", text: "Hi {{1}}, booked. – Rajesh Laptop Repairs", example: { body_text: [["Ravi"]] } }],
    });
  });

  it("recognises a template that already exists in WhatsApp Manager", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Invalid parameter", error_subcode: 2388024, error_user_msg: "Content in this language already exists" } }), { status: 400 }));
    const r = await new MetaCloudProvider(config, fetchImpl as never).createTemplate({ name: "x", languageCode: "te", category: "UTILITY", body: "a {{1}} b", examples: ["1"] });
    expect(r.alreadyExists).toBe(true);
    expect(r.ok).toBe(false);
  });

  it("reports Meta's own reason when a template is refused", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Invalid parameter", error_user_msg: "Variables can't be at the end of the template." } }), { status: 400 }));
    const r = await new MetaCloudProvider(config, fetchImpl as never).createTemplate({ name: "x", languageCode: "hi", category: "UTILITY", body: "a {{1}}", examples: ["1"] });
    expect(r).toEqual({ ok: false, error: "Variables can't be at the end of the template." });
  });

  it("never calls Meta when the account is not configured", async () => {
    const fetchImpl = vi.fn();
    const r = await new MetaCloudProvider({ ...(config as object), businessAccountId: null } as never, fetchImpl as never).createTemplate({ name: "x", languageCode: "en", category: "UTILITY", body: "a {{1}} b", examples: ["1"] });
    expect(r.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("MetaCloudProvider.connectWebhook", () => {
  const full = { ...(config as object), appId: "999", verifyToken: "verify-me" } as never;

  it("registers the callback with the app token, then subscribes the WhatsApp account", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    const r = await new MetaCloudProvider(full, fetchImpl as never).connectWebhook("https://laptoprefix.in/api/whatsapp/webhook");
    expect(r).toEqual({ ok: true });
    const [subUrl, subInit] = fetchImpl.mock.calls[0]!;
    expect(subUrl).toBe("https://graph.facebook.com/v21.0/999/subscriptions");
    const form = new URLSearchParams(subInit.body as string);
    expect(form.get("object")).toBe("whatsapp_business_account");
    expect(form.get("callback_url")).toBe("https://laptoprefix.in/api/whatsapp/webhook");
    expect(form.get("verify_token")).toBe("verify-me");
    expect(form.get("fields")).toBe("messages");
    expect(form.get("access_token")).toBe("999|s");
    const [wabaUrl, wabaInit] = fetchImpl.mock.calls[1]!;
    expect(wabaUrl).toBe("https://graph.facebook.com/v21.0/222/subscribed_apps");
    expect(wabaInit.headers.Authorization).toBe("Bearer token");
  });

  it("does nothing without META_APP_ID", async () => {
    const fetchImpl = vi.fn();
    const r = await new MetaCloudProvider(config, fetchImpl as never).connectWebhook("https://x/api/whatsapp/webhook");
    expect(r.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports Meta's reason when verification fails", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "(#2200) Callback verification failed" } }), { status: 400 }));
    const r = await new MetaCloudProvider(full, fetchImpl as never).connectWebhook("https://x/api/whatsapp/webhook");
    expect(r).toEqual({ ok: false, error: "(#2200) Callback verification failed" });
  });
});
