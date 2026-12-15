/**
 * Regression for live errors on laptoprefix.in: server pages called helpers that lived in
 * "use client" files (/refurbished/[id], /<username>), and Firestore Timestamps were passed to client
 * components (/gallery, home page reels).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const src = (p: string) => readFileSync(join(__dirname, "../../src", p), "utf8");

describe("server pages only call server-safe helpers", () => {
  it("helper modules are not client modules", () => {
    for (const f of ["lib/public/image-url.ts", "features/profile/theme-vars.ts", "features/profile/profile-url.ts"]) expect(src(f)).not.toMatch(/^\s*["']use client["']/);
  });
  it("the pages import the helpers from those modules", () => {
    expect(src("app/(public)/refurbished/[id]/page.tsx")).toMatch(/refurbishedImageUrl } from "@\/lib\/public\/image-url"/);
    expect(src("app/(public)/[username]/page.tsx")).toMatch(/themeVars } from "@\/features\/profile\/theme-vars"/);
  });
  it("helpers still work", async () => {
    const { refurbishedImageUrl } = await import("@/lib/public/image-url");
    expect(refurbishedImageUrl("b", "refurb/x.webp")).toBe("https://firebasestorage.googleapis.com/v0/b/b/o/refurb%2Fx.webp?alt=media");
    const { themeVars } = await import("@/features/profile/theme-vars");
    expect((themeVars({ accent: "#2563EB", background: "dark", font: "sans" } as never) as Record<string, string>)["--p-on-accent"]).toBe("#FFFFFF");
  });
});

const h = vi.hoisted(() => ({ docs: [] as { id: string; data: () => Record<string, unknown> }[] }));
vi.mock("../../../../packages/server/src/firebase", () => ({
  db: () => ({ collection: () => ({ where: () => ({ limit: () => ({ get: async () => ({ docs: h.docs }) }) }) }) }),
}));

describe("public media is plain data", () => {
  it("drops Timestamps and staff ids before reaching the browser", async () => {
    class Ts { constructor(public _seconds: number) {} toMillis() { return this._seconds * 1000; } }
    h.docs = [{ id: "m1", data: () => ({ type: "instagram", title: "Reel", caption: null, instagramUrl: "https://www.instagram.com/reel/A/", storagePath: null, thumbnailPath: null, displayOrder: 1, active: true, createdAt: new Ts(1), updatedAt: new Ts(2), createdBy: "uid1" }) }];
    const { listPublicMedia } = await import("../../../../packages/server/src/modules/media");
    const [m] = await listPublicMedia();
    expect(m).toEqual({ id: "m1", type: "instagram", title: "Reel", caption: null, category: null, altText: null, instagramUrl: "https://www.instagram.com/reel/A/", storagePath: null, thumbnailPath: null, displayOrder: 1, active: true });
    expect(() => structuredClone(m)).not.toThrow();
  });
});
