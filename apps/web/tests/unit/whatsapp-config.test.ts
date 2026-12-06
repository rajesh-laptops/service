import { describe, expect, it } from "vitest";
import { readWhatsAppConfig } from "@lsc/server";

describe("WhatsApp settings", () => {
  it("removes invisible characters copied from Meta's pages", () => {
    const c = readWhatsAppConfig({ META_WHATSAPP_PHONE_NUMBER_ID: "⁨123456789012204⁩ ", WHATSAPP_ACCESS_TOKEN: "​EAAG-token﻿" });
    expect(c.phoneNumberId).toBe("123456789012204");
    expect(c.accessToken).toBe("EAAG-token");
  });
});
