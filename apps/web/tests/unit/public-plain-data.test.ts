import { Timestamp } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("public pages pass only plain data to the browser", () => {
  it("turns Firestore Timestamps and class instances into plain values (fixes /gallery crash)", async () => {
    const { toPlain } = await import("@/lib/public/cache");
    const created = Timestamp.fromMillis(Date.UTC(2026, 11, 8, 6, 25, 8));
    const nullProto = Object.assign(Object.create(null) as Record<string, unknown>, { a: 1 });
    const out = toPlain({ id: "m1", type: "photo", createdAt: created, updatedAt: { _seconds: 1796710000, _nanoseconds: 769000000 }, nested: [{ at: created }], extra: nullProto, missing: undefined });
    expect(out.createdAt).toBe("2026-12-08T06:25:08.000Z");
    expect(typeof out.updatedAt).toBe("string");
    expect((out.nested[0] as { at: unknown }).at).toBe("2026-12-08T06:25:08.000Z");
    expect(Object.getPrototypeOf(out.extra)).toBe(Object.prototype);
    expect("missing" in out).toBe(false);
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });

  it("caches the plain copy and serves fresh hits without re-querying", async () => {
    const { getOrFetchPublic, invalidatePublicCache } = await import("@/lib/public/cache");
    invalidatePublicCache();
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return [{ createdAt: Timestamp.fromMillis(0), calls }];
    };
    const first = await getOrFetchPublic("test:plain", loader, { ttlMs: 60_000, staleMs: 300_000 });
    const second = await getOrFetchPublic("test:plain", loader, { ttlMs: 60_000, staleMs: 300_000 });
    expect(first[0]!.createdAt).toBe("1970-01-01T00:00:00.000Z");
    expect(second).toEqual(first);
    expect(calls).toBe(1);
  });

  it("clears both list and detail keys on prefix invalidation", async () => {
    const { getOrFetchPublic, invalidatePublicCache } = await import("@/lib/public/cache");
    invalidatePublicCache();
    let listCalls = 0;
    let detailCalls = 0;
    await getOrFetchPublic("public:refurbished", async () => (++listCalls, ["a"]), { ttlMs: 60_000 });
    await getOrFetchPublic("public:refurbished:id1", async () => (++detailCalls, { id: "id1" }), { ttlMs: 60_000 });
    invalidatePublicCache(["public:refurbished"]);
    await getOrFetchPublic("public:refurbished", async () => (++listCalls, ["b"]), { ttlMs: 60_000 });
    await getOrFetchPublic("public:refurbished:id1", async () => (++detailCalls, { id: "id1-v2" }), { ttlMs: 60_000 });
    expect(listCalls).toBe(2);
    expect(detailCalls).toBe(2);
  });
});
