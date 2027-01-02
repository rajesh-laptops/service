/**
 * Website content approval workflow (refurbished laptops, blogs, posts, gallery, Instagram):
 * staff draft → submit → manager approves (publishes) or rejects with a note → public lists update.
 * Real command gateway + in-memory Firestore.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

type TestCaller = { uid: string; role: "admin" | "staff"; displayName: string; permissions: string[]; status: "active" };
const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, caller: null as unknown as TestCaller }));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
vi.mock("../../../../packages/server/src/modules/users", async (orig) => ({
  ...(await orig<object>()),
  verifyIdTokenStrict: async () => ({ uid: h.caller.uid }),
  loadCaller: async () => ({ ...h.caller }),
}));

import { executeCommand, listPublicSitePosts } from "@lsc/server";

const NAME = "TEST – Claude – delete me";
const AUTHOR: TestCaller = { uid: "author1", role: "staff", displayName: `${NAME} author`, permissions: ["content.create"], status: "active" };
const AUTHOR2: TestCaller = { uid: "author2", role: "staff", displayName: `${NAME} author2`, permissions: ["content.create"], status: "active" };
const MANAGER: TestCaller = { uid: "manager1", role: "staff", displayName: `${NAME} manager`, permissions: ["content.create", "content.publish"], status: "active" };
const OTHER: TestCaller = { uid: "other1", role: "staff", displayName: `${NAME} other`, permissions: ["services.view"], status: "active" };

const as = (c: TestCaller) => {
  h.caller = c;
};
let n = 0;
const run = <T = Record<string, unknown>>(command: string, input: unknown) =>
  executeCommand(command, input, { idToken: "t", requestId: `test-req-${++n}-abcdefgh`, ip: "127.0.0.1", processNotifications: false }) as Promise<T>;
const get = async (col: string, id: string) => (await h.db.collection(col).doc(id).get()).data() as Record<string, unknown>;
const code = (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string }) => e.code ?? "error");

const listing = { title: `${NAME} laptop`, brand: "Dell", model: "Latitude 7490", grade: "A", pricePaise: 2_500_000, warrantyMonths: 3, images: [] };
const post = { title: `${NAME} offer`, caption: "20% off battery replacement this week.", category: "offer", images: [] };

beforeEach(() => {
  h.db = new FakeDb();
});

describe("simplified content publishing", () => {
  it("staff drafts stay hidden; only an authorized publisher can publish directly", async () => {
    as(AUTHOR);
    const { listingId } = await run<{ listingId: string }>("upsertRefurbishedListing", { ...listing, status: "available" });
    expect((await get("refurbishedListings", listingId)).status).toBe("hidden");
    expect(await code(run("submitContent", { type: "refurbished", id: listingId }))).toBe("FORBIDDEN");
    expect(await code(run("setContentPublished", { type: "refurbished", id: listingId, published: true }))).toBe("FORBIDDEN");
    as(MANAGER);
    await run("setContentPublished", { type: "refurbished", id: listingId, published: true });
    const d = await get("refurbishedListings", listingId);
    expect(d.status).toBe("available");
    expect(d.workflow).toBe("approved");
    expect(d.reviewedBy).toBe(MANAGER.uid);
    expect((await h.db.collection("auditLogs").get()).docs.map(x => x.data()?.action)).toContain("content.publish");
  });

  it("preserves legacy posts and blocks create, modify, publish and delete via direct commands", async () => {
    const legacy = { ...post, status: "published", workflow: "approved", createdByUid: AUTHOR.uid, displayOrder: 0 };
    await h.db.collection("sitePosts").doc("legacy").set(legacy);
    for (const caller of [AUTHOR, AUTHOR2, MANAGER, OTHER]) {
      as(caller);
      for (const [name, input] of [
        ["saveSitePost", post], ["saveSitePost", { ...post, postId: "legacy" }],
        ["deleteSitePost", { postId: "legacy" }], ["reviewContent", { type: "post", id: "legacy", decision: "approve" }],
        ["setContentPublished", { type: "post", id: "legacy", published: false }],
      ] as const) expect(await code(run(name, input))).toBe("FORBIDDEN");
      expect(await get("sitePosts", "legacy")).toEqual(legacy);
    }
    expect((await listPublicSitePosts()).map(p => p.title)).toContain(legacy.title);
  });

  it("retired mutations are rejected even for admins; existing permission checks still apply", async () => {
    as({ ...MANAGER, role: "admin" });
    for (const name of ["saveDigitalProfile", "saveQrDesign", "deleteQrDesign", "saveOffer", "setOfferActive", "deleteOffer", "registerPushToken", "listPromotionRecipients"]) {
      expect(await code(run(name, {}))).toBe("FORBIDDEN");
    }
    as(OTHER);
    expect(await code(run("listContent", { scope: "mine" }))).toBe("FORBIDDEN");
  });

  it("blog: staff cannot publish; a manager can", async () => {
    as(AUTHOR);
    const blog = { title: `${NAME} blog`, slug: "test-claude-delete-me", excerpt: "A short summary of this test article for the list.", content: "x ".repeat(80), category: "repair_tips", tags: [] };
    const { postId } = await run<{ postId: string }>("saveBlogPost", blog);
    expect((await get("blogPosts", postId)).status).not.toBe("PUBLISHED");
    expect(await code(run("setBlogPostStatus", { postId, status: "PUBLISHED" }))).not.toBe("ok");
    as(MANAGER);
    await run("setBlogPostStatus", { postId, status: "PUBLISHED" });
    expect((await get("blogPosts", postId)).status).toBe("PUBLISHED");
  });
});
