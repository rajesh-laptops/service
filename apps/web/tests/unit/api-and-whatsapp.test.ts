import { z } from "zod";
import { parseJsonBody, withApiHandler } from "@/lib/api/server";
import { parseServerEnv } from "@/lib/env/server-env";
import { AppError } from "@/lib/errors";
import { redact } from "@/lib/logging";
import { computeWhatsAppStatus } from "@/lib/whatsapp/status";
import {
  verifyMetaSignature,
  verifySubscription,
} from "../../../../functions/src/whatsapp/signature";
import { createHmac } from "node:crypto";
import { PUT as putWhatsAppConfig } from "@/app/api/whatsapp/config/route";
import { POST as postStaff } from "@/app/api/staff/route";

describe("API handler envelope", () => {
  it("maps AppError to status code and ApiResponse shape", async () => {
    const handler = withApiHandler("t", async () => {
      throw new AppError("FORBIDDEN", "nope");
    });
    const res = await handler(new Request("http://x/api"), {});
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toMatchObject({ ok: false, error: { code: "FORBIDDEN", message: "nope" } });
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });
  it("hides internal error details", async () => {
    const handler = withApiHandler("t", async () => {
      throw new Error("database password=hunter2 leaked");
    });
    const body = await (await handler(new Request("http://x/api"), {})).json();
    expect(body.error.code).toBe("INTERNAL");
    expect(JSON.stringify(body)).not.toContain("hunter2");
  });
  it("validates JSON bodies with field errors", async () => {
    const req = new Request("http://x", { method: "POST", body: JSON.stringify({ n: 1 }) });
    await expect(parseJsonBody(req, z.object({ n: z.string() }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fieldErrors: { n: expect.any(Array) },
    });
    await expect(
      parseJsonBody(new Request("http://x", { method: "POST", body: "{bad" }), z.object({})),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});

describe("privileged routes require authentication", () => {
  it("rejects WhatsApp configuration writes without a session", async () => {
    const res = await putWhatsAppConfig(
      new Request("http://x/api/whatsapp/config", {
        method: "PUT",
        body: JSON.stringify({ phoneNumberId: "123456789012", businessAccountId: "123456789012" }),
      }),
      {},
    );
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
  });
  it("rejects staff creation without a session (before reading the body)", async () => {
    const res = await postStaff(
      new Request("http://x/api/staff", {
        method: "POST",
        headers: { authorization: "Bearer " },
        body: "not json",
      }),
      {},
    );
    expect(res.status).toBe(401);
  });
});

describe("WhatsApp status never exposes secrets", () => {
  it("is not_configured with no env", () => {
    expect(computeWhatsAppStatus(parseServerEnv({})).state).toBe("not_configured");
  });
  it("masks identifiers and only reports token presence", () => {
    const env = parseServerEnv({
      WHATSAPP_PHONE_NUMBER_ID: "109876543210987",
      WHATSAPP_BUSINESS_ACCOUNT_ID: "209876543210987",
      WHATSAPP_ACCESS_TOKEN: "EAAG-super-secret-token",
      WHATSAPP_APP_SECRET: "app-secret-value",
    });
    const status = computeWhatsAppStatus(env);
    const serialized = JSON.stringify(status);
    expect(status.state).toBe("disconnected"); // never "connected" without a verified Graph API check
    expect(status.hasAccessToken).toBe(true);
    expect(serialized).not.toContain("EAAG-super-secret-token");
    expect(serialized).not.toContain("app-secret-value");
    expect(serialized).not.toContain("109876543210987");
    expect(status.phoneNumberIdMasked).toBe("••••••0987");
  });
});

describe("logger redaction", () => {
  it("redacts sensitive keys recursively", () => {
    expect(
      redact({ accessToken: "x", nested: { privateKey: "y", ok: 1 }, list: [{ password: "z" }] }),
    ).toEqual({
      accessToken: "[REDACTED]",
      nested: { privateKey: "[REDACTED]", ok: 1 },
      list: [{ password: "[REDACTED]" }],
    });
  });
});

describe("Meta webhook signature (Cloud Functions)", () => {
  const secret = "test-app-secret";
  const body = Buffer.from(JSON.stringify({ object: "whatsapp_business_account" }));
  const sig = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  it("accepts a valid signature", () => {
    expect(verifyMetaSignature(body, sig, secret)).toBe(true);
  });
  it("rejects tampered, missing or malformed signatures", () => {
    expect(verifyMetaSignature(Buffer.from("{}"), sig, secret)).toBe(false);
    expect(verifyMetaSignature(body, undefined, secret)).toBe(false);
    expect(verifyMetaSignature(body, "sha1=abc", secret)).toBe(false);
    expect(verifyMetaSignature(body, sig, "")).toBe(false);
  });
  it("verifies the subscription handshake", () => {
    expect(
      verifySubscription(
        { "hub.mode": "subscribe", "hub.verify_token": "tok", "hub.challenge": "42" },
        "tok",
      ),
    ).toBe("42");
    expect(
      verifySubscription(
        { "hub.mode": "subscribe", "hub.verify_token": "bad", "hub.challenge": "42" },
        "tok",
      ),
    ).toBeNull();
    expect(
      verifySubscription(
        { "hub.mode": "subscribe", "hub.verify_token": "", "hub.challenge": "42" },
        "",
      ),
    ).toBeNull();
  });
});
