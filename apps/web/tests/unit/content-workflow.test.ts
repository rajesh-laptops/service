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

describe("staff drafts stay off the website until a manager approves", () => {
  it("refurbished: draft is hidden, submit → pending, approve → available", async () => {
    as(AUTHOR);
    const { listingId } = await run<{ listingId: string }>("upsertRefurbishedListing", { ...listing, status: "available" });
    let d = await get("refurbishedListings", listingId);
    expect(d.status).toBe("hidden"); // a staff member cannot put it live by choosing "available"
    expect(d.workflow).toBe("draft");
    expect(d.createdByUid).toBe(AUTHOR.uid);

    expect(await code(run("setRefurbishedPublished", { listingId, published: true }))).not.toBe("ok");
    expect(await code(run("reviewContent", { type: "refurbished", id: listingId, decision: "approve" }))).not.toBe("ok");

    await run("submitContent", { type: "refurbished", id: listingId });
    expect((await get("refurbishedListings", listingId)).workflow).toBe("pending");

    as(MANAGER);
    const pending = await run<{ rows: { id: string }[] }>("listContent", { scope: "pending" });
    expect(pending.rows.map((r) => r.id)).toContain(listingId);
    await run("reviewContent", { type: "refurbished", id: listingId, decision: "approve" });
    d = await get("refurbishedListings", listingId);
    expect(d.status).toBe("available");
    expect(d.workflow).toBe("approved");
    expect(d.reviewedBy).toBe(MANAGER.uid);
  });

  it("a rejection needs a note, goes back to the author, and the author can fix and resubmit", async () => {
    as(AUTHOR);
    const { postId } = await run<{ postId: string }>("saveSitePost", post);
    await run("submitContent", { type: "post", id: postId });
    as(MANAGER);
    expect(await code(run("reviewContent", { type: "post", id: postId, decision: "reject" }))).not.toBe("ok");
    await run("reviewContent", { type: "post", id: postId, decision: "reject", note: "Please add a photo." });
    let d = await get("sitePosts", postId);
    expect(d.workflow).toBe("rejected");
    expect(d.reviewNote).toBe("Please add a photo.");
    expect(d.status).toBe("draft");

    as(AUTHOR);
    await run("saveSitePost", { ...post, postId, caption: "20% off battery replacement — now with photo." });
    d = await get("sitePosts", postId);
    expect(d.workflow).toBe("draft");
    await run("submitContent", { type: "post", id: postId });
    expect((await get("sitePosts", postId)).workflow).toBe("pending");
  });

  it("staff cannot edit someone else's content or approve their own; people without content access are refused", async () => {
    as(AUTHOR);
    const { postId } = await run<{ postId: string }>("saveSitePost", post);
    as(AUTHOR2);
    expect(await code(run("saveSitePost", { ...post, postId, title: `${NAME} changed` }))).not.toBe("ok");
    expect(await code(run("deleteSitePost", { postId }))).not.toBe("ok");
    as(OTHER);
    expect(await code(run("saveSitePost", post))).not.toBe("ok");
    expect(await code(run("listContent", { scope: "mine" }))).not.toBe("ok");
    as(AUTHOR);
    expect(await code(run("listContent", { scope: "pending" }))).not.toBe("ok");
    // The author may delete their own draft.
    expect(await code(run("deleteSitePost", { postId }))).toBe("ok");
  });

  it("every step is in the activity log", async () => {
    as(AUTHOR);
    const { postId } = await run<{ postId: string }>("saveSitePost", post);
    await run("submitContent", { type: "post", id: postId });
    as(MANAGER);
    await run("reviewContent", { type: "post", id: postId, decision: "approve" });
    const logs = (await h.db.collection("auditLogs").get()).docs.map((x) => x.data()?.action as string);
    expect(logs).toEqual(expect.arrayContaining(["post.create", "content.submit", "content.approve"]));
  });
});

describe("public posts", () => {
  it("only approved posts whose time has come appear, newest first", async () => {
    as(AUTHOR);
    await run("saveSitePost", { ...post, title: `${NAME} draft` });
    as(MANAGER);
    await run("saveSitePost", { ...post, title: `${NAME} live` });
    await run("saveSitePost", { ...post, title: `${NAME} later`, publishAt: new Date(Date.now() + 86_400_000).toISOString() });
    const titles = (await listPublicSitePosts()).map((p) => p.title);
    expect(titles).toEqual([`${NAME} live`]);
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
