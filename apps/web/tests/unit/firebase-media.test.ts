import { describe, expect, it } from "vitest";
import { isPrivateMediaPath, mediaBucketName, publicDownloadUrl, type Caller } from "@lsc/server";
import { mediaObjectPath, productImagePathSchema } from "@lsc/validation";
import { getMediaStorageStatus } from "@/lib/storage/provider";
import { canReadPrivateMedia } from "@/lib/storage/access";

const SA = JSON.stringify({ project_id: "demo", client_email: "x@demo.iam.gserviceaccount.com", private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n" });

function caller(p: Partial<Caller>): Caller {
  return {
    uid: "u1",
    role: "staff",
    status: "active",
    permissions: [],
    dealerPermissions: [],
    displayName: "T",
    email: null,
    phone: null,
    customerId: null,
    dealerId: null,
    preferredLocale: "en",
    ...p,
  } as Caller;
}

describe("Firebase Storage media", () => {
  it("uses Firebase Storage by default when a bucket is configured", () => {
    expect(getMediaStorageStatus({ FIREBASE_STORAGE_BUCKET: "b.firebasestorage.app", FIREBASE_SERVICE_ACCOUNT_JSON: SA })).toMatchObject({ configured: true, provider: "firebase" });
    expect(getMediaStorageStatus({ NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "b.appspot.com" })).toMatchObject({ configured: false, provider: "firebase", missing: ["FIREBASE_SERVICE_ACCOUNT_JSON"] });
    expect(mediaBucketName({ FIREBASE_CONFIG: JSON.stringify({ storageBucket: "fn-bucket" }) })).toBe("fn-bucket");
    expect(mediaBucketName({ FIREBASE_STORAGE_BUCKET: "gs://b/" })).toBe("b");
  });

  it("keeps selfies, service photos and dealer submissions private; website photos public", () => {
    expect(isPrivateMediaPath("attendance/u1/2026-12-06/x.jpg")).toBe(true);
    expect(isPrivateMediaPath("customers/c1/services/s1/intake/x.jpg")).toBe(true);
    expect(isPrivateMediaPath("dealers/d1/submissions/k/x.webm")).toBe(true);
    expect(isPrivateMediaPath("dealers/d1/products/p/x.jpg")).toBe(false);
    expect(isPrivateMediaPath("gallery/k/x.jpg")).toBe(false);
  });

  it("only lets the owner or authorised staff view private files", () => {
    const selfie = "attendance/u1/2026-12-06/x.jpg";
    expect(canReadPrivateMedia(caller({ uid: "u1" }), selfie)).toBe(true);
    expect(canReadPrivateMedia(caller({ uid: "u2" }), selfie)).toBe(false);
    expect(canReadPrivateMedia(caller({ uid: "u2", permissions: ["attendance.manage"] }), selfie)).toBe(true);
    expect(canReadPrivateMedia(caller({ uid: "a", role: "admin" }), selfie)).toBe(true);
    expect(canReadPrivateMedia(caller({ role: "dealer", dealerId: "d1" }), "dealers/d1/submissions/k/x.jpg")).toBe(true);
    expect(canReadPrivateMedia(caller({ role: "dealer", dealerId: "d2" }), "dealers/d1/submissions/k/x.jpg")).toBe(false);
    expect(canReadPrivateMedia(caller({ role: "customer", customerId: "c1" }), "customers/c1/uploads/x.jpg")).toBe(true);
    expect(canReadPrivateMedia(caller({ role: "customer", customerId: "c2" }), "customers/c1/uploads/x.jpg")).toBe(false);
  });

  it("accepts Firebase download URLs for dealer listing photos", () => {
    const path = "dealers/d1/products/AbCdEfGhIjKlMnOpQrSt/1700-abc-photo.jpg";
    const url = publicDownloadUrl("b.firebasestorage.app", path, "tok");
    expect(mediaObjectPath(url)).toBe(path);
    expect(productImagePathSchema.safeParse(url).success).toBe(true);
    expect(productImagePathSchema.safeParse(publicDownloadUrl("b", "gallery/x/y.jpg", "t")).success).toBe(false);
  });
});

import { renderTemplate } from "@/features/admin/whatsapp-preview";

describe("WhatsApp live preview", () => {
  it("renders a queued job exactly as the customer will receive it", () => {
    const text = renderTemplate("booking_received", "en", { customer_first_name: "Ravi", repair_id: "RLR-1001" });
    expect(text).toContain("Hi Ravi");
    expect(text).toContain("RLR-1001");
    expect(text).not.toMatch(/\{\{\d+\}\}/);
  });
});
