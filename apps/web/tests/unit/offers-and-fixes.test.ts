import { describe, expect, it } from "vitest";
import { DEFAULT_OFFER_TEMPLATE, offerStatus, offerVariables, renderOfferMessage, stagePath, statusPath, type OfferLike } from "@lsc/business-rules";
import { ownsProfileMedia } from "@lsc/server";
import { saveDigitalProfileSchema, saveOfferSchema, saveWhatsAppTemplatesSchema } from "@lsc/validation";

const shop = { shopName: "Rajesh Laptop Repairs", shopPhone: "+91 91824 57516", shopAddress: "Mukarampura, Karimnagar", mapLink: "https://www.google.com/maps?q=18.436719,79.123160" };
const offer: OfferLike = {
  title: "Diwali Service Offer",
  description: "Full cleaning and health check.",
  discountType: "percent",
  discountPercent: 20,
  originalPricePaise: 150000,
  offerPricePaise: 120000,
  startsOn: "2026-12-10",
  endsOn: "2026-12-31",
  appliesTo: ["Laptop servicing"],
  imageUrl: "https://firebasestorage.googleapis.com/v0/b/x/o/offers%2Fbanner.jpg?alt=media",
  terms: "Walk-in only.",
  active: true,
};

describe("offers", () => {
  it("derives active / scheduled / expired / inactive from dates", () => {
    expect(offerStatus(offer, "2026-12-09")).toBe("scheduled");
    expect(offerStatus(offer, "2026-12-10")).toBe("active");
    expect(offerStatus(offer, "2026-12-31")).toBe("active");
    expect(offerStatus(offer, "2027-01-01")).toBe("expired");
    expect(offerStatus({ ...offer, active: false }, "2026-12-15")).toBe("inactive");
  });
  it("builds a complete WhatsApp offer message with contact, map and image link", () => {
    const m = renderOfferMessage(DEFAULT_OFFER_TEMPLATE, offerVariables(offer, shop));
    for (const part of ["Diwali Service Offer", "20% OFF", "₹1,200", "₹1,500", "Full cleaning", "Laptop servicing", "10 Dec 2026", "31 Dec 2026", "Walk-in only.", "+91 91824 57516", "Karimnagar", shop.mapLink, offer.imageUrl!]) {
      expect(m).toContain(part);
    }
    expect(m).not.toMatch(/\{\w+\}|undefined|null/);
    const link = `https://wa.me/919876543210?text=${encodeURIComponent(m)}`;
    expect(new URL(link).searchParams.get("text")).toBe(m);
  });
  it("drops empty lines when there is no price, image or map link", () => {
    const m = renderOfferMessage(DEFAULT_OFFER_TEMPLATE, offerVariables({ ...offer, discountType: "none", discountPercent: null, originalPricePaise: null, offerPricePaise: null, imageUrl: null }, { ...shop, mapLink: "" }));
    expect(m).not.toMatch(/\n{3,}/);
    expect(m).not.toMatch(/📷|🗺️\s*$/m);
    expect(m).toContain("Diwali Service Offer");
  });
  it("validates offers", () => {
    const base = { title: "Diwali Service Offer", startsOn: "2026-12-10", endsOn: "2026-12-31", discountType: "percent", discountPercent: 20 };
    expect(saveOfferSchema.safeParse(base).success).toBe(true);
    expect(saveOfferSchema.safeParse({ ...base, endsOn: "2026-12-01" }).success).toBe(false);
    expect(saveOfferSchema.safeParse({ ...base, discountPercent: null }).success).toBe(false);
    expect(saveOfferSchema.safeParse({ ...base, discountType: "fixed", discountAmountPaise: 50000 }).success).toBe(true);
    expect(saveOfferSchema.safeParse({ ...base, originalPricePaise: 100000, offerPricePaise: 150000 }).success).toBe(false);
    expect(saveOfferSchema.safeParse({ ...base, imageUrl: "javascript:alert(1)" }).success).toBe(false);
  });
  it("lets the owner edit the offer template", () => {
    expect(saveWhatsAppTemplatesSchema.safeParse({ offer: "🎉 {offerTitle} — {discount}" }).success).toBe(true);
  });
});

describe("digital profile photo (regression: 'Upload the profile photo from this page')", () => {
  const uid = "abcUID123";
  it("accepts the URL-encoded Firebase download URL for the user's own folder", () => {
    expect(ownsProfileMedia(`https://firebasestorage.googleapis.com/v0/b/rajesh.firebasestorage.app/o/profiles%2F${uid}%2F1700-ab12-photo.jpg?alt=media&token=t`, uid)).toBe(true);
    expect(ownsProfileMedia(`https://storage.googleapis.com/rajesh/profiles/${uid}/1700-photo.jpg`, uid)).toBe(true);
  });
  it("rejects another user's folder or other paths", () => {
    expect(ownsProfileMedia("https://firebasestorage.googleapis.com/v0/b/x/o/profiles%2FotherUser%2Fp.jpg?alt=media", uid)).toBe(false);
    expect(ownsProfileMedia("https://evil.example/profiles-abcUID123/p.jpg", uid)).toBe(false);
    expect(ownsProfileMedia("%E0%A4%A", uid)).toBe(false);
  });
  it("accepts a cover photo", () => {
    const r = saveDigitalProfileSchema.safeParse({ username: "rajesh-kuthadi", displayName: "Rajesh", coverUrl: "https://firebasestorage.googleapis.com/x", published: true });
    expect(r.success).toBe(true);
  });
});

describe("Change status dialog (regression: 'set by its dedicated workflow')", () => {
  it("finds a path from any active status to Delivered", () => {
    for (const from of ["ASSIGNED_TO_TECHNICIAN", "REPAIR_IN_PROGRESS", "READY_FOR_COLLECTION", "PAID"] as const) {
      const p = statusPath(from, "DELIVERED");
      expect(p?.at(-1)).toBe("DELIVERED");
    }
    expect(statusPath("REPAIR_IN_PROGRESS", "TESTING_PASSED")?.at(-1)).toBe("TESTING_PASSED");
    expect(statusPath("AWAITING_CUSTOMER_APPROVAL", "APPROVED")).toEqual(["APPROVED"]);
  });
  it("does not walk through hold/cancel unless asked", () => {
    const p = statusPath("ASSIGNED_TO_TECHNICIAN", "DELIVERED")!;
    expect(p).not.toContain("ON_HOLD");
    expect(p).not.toContain("CANCELLED");
  });
  it("keeps the one-tap stage path consistent", () => {
    expect(stagePath("ASSIGNED_TO_TECHNICIAN", "delivered")?.at(-1)).toBe("DELIVERED");
  });
});
