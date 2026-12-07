import { afterEach, describe, expect, it } from "vitest";
import { trackingPathFor } from "@lsc/server";
import { trackRepairIdSchema } from "@lsc/validation";

const ORIGINAL = process.env.TRACKING_LINK_SECRET;
afterEach(() => {
  process.env.TRACKING_LINK_SECRET = ORIGINAL;
});

describe("customer tracking access", () => {
  it("signs WhatsApp/booking tracking links when a secret is configured", () => {
    process.env.TRACKING_LINK_SECRET = "test-secret-for-tracking-links-123";
    const a = new URL(`https://x${trackingPathFor("RLR-7K4M-9P2X")}`);
    const b = new URL(`https://x${trackingPathFor("RLR-7K4M-9P2Y")}`);
    expect(a.searchParams.get("id")).toBe("RLR-7K4M-9P2X");
    expect(a.searchParams.get("k")).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.searchParams.get("k")).not.toBe(b.searchParams.get("k"));
  });

  it("accepts the last 4 digits or a full mobile number, and rejects 1-3 digits", () => {
    expect(trackRepairIdSchema.safeParse({ repairId: "RLR-7K4M-9P2X", phone: "4321" }).success).toBe(true);
    expect(trackRepairIdSchema.safeParse({ repairId: "RLR-7K4M-9P2X", phone: "+91 98765 54321" }).data?.phone).toBe("919876554321");
    expect(trackRepairIdSchema.safeParse({ repairId: "RLR-7K4M-9P2X", phone: "21" }).success).toBe(false);
  });
});
