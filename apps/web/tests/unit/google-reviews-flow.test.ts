/**
 * Google Business Profile end to end with a simulated Google: Connect (state check) → callback
 * stores the refresh token and picks the location → Sync Now pulls every page → website shows
 * only synced reviews. Runs the real server code against an in-memory Firestore.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, session: { kind: "ok", caller: { uid: "admin1", role: "admin", displayName: "TEST – Claude – delete me", permissions: [] } } as unknown }));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
vi.mock("@/lib/session/server", () => ({ getSession: async () => h.session }));

import { clearPublicReviewsCache, listPublicReviews, syncGoogleReviews } from "../../../../packages/server/src/reviews/service";
import { buildGbpAuthUrl, completeGbpOAuth, resolveGbpConfig } from "../../../../packages/server/src/reviews/gbp";

const ENV = { GBP_CLIENT_ID: "client-id.apps.googleusercontent.com", GBP_CLIENT_SECRET: "test-secret", NEXT_PUBLIC_APP_URL: "https://laptoprefix.in" };

type Route = (url: string, init?: RequestInit) => Response | Promise<Response>;
function fakeGoogle(routes: Record<string, Route | Route[]>) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    const key = Object.keys(routes).find((k) => url.startsWith(k));
    if (!key) throw new Error(`unexpected request ${url}`);
    const r = routes[key]!;
    const handler = Array.isArray(r) ? (r.length > 1 ? r.shift()! : r[0]!) : r;
    return handler(url, init);
  });
  return Object.assign(fn as unknown as typeof fetch, { calls });
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const review = (id: string, stars: string, comment: string, name = "Ravi") => ({ reviewId: id, reviewer: { displayName: name }, starRating: stars, comment, createTime: `2026-12-0${id.length % 9}T10:00:00Z` });

beforeEach(() => {
  clearPublicReviewsCache();
  h.db = new FakeDb();
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubEnv("GBP_REFRESH_TOKEN", "");
  vi.stubEnv("GBP_ACCOUNT_ID", "");
  vi.stubEnv("GBP_LOCATION_ID", "");
  vi.stubEnv("GBP_REDIRECT_URI", "");
});

describe("Connect Google", () => {
  it("sends Google the exact registered callback, offline business.manage access and a state", () => {
    const u = new URL(buildGbpAuthUrl("state123", ENV));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("redirect_uri")).toBe("https://laptoprefix.in/api/google/oauth/callback");
    expect(u.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/business.manage");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toBe("consent");
    expect(u.searchParams.get("state")).toBe("state123");
  });

  it("start route canonicalizes www host and sets signed state cookie matching exact redirect_uri", async () => {
    const { GET } = await import("@/app/api/google/oauth/start/route");
    const wwwReq = new NextRequest("https://www.laptoprefix.in/api/google/oauth/start", { headers: { host: "www.laptoprefix.in" } });
    const wwwRes = await GET(wwwReq);
    expect(wwwRes.headers.get("location")).toBe("https://laptoprefix.in/api/google/oauth/start");

    const apexReq = new NextRequest("https://laptoprefix.in/api/google/oauth/start", { headers: { host: "laptoprefix.in" } });
    const apexRes = await GET(apexReq);
    const authUrl = new URL(apexRes.headers.get("location")!);
    expect(authUrl.origin + authUrl.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(authUrl.searchParams.get("redirect_uri")).toBe("https://laptoprefix.in/api/google/oauth/callback");
    expect(authUrl.searchParams.get("state")?.startsWith("v1.")).toBe(true);
    expect(apexRes.cookies.get("gbp_oauth_state")?.value).toBe(authUrl.searchParams.get("state"));
  });

  it("callback rejects a missing or forged state and surfaces redirect_uri_mismatch details", async () => {
    const { GET } = await import("@/app/api/google/oauth/callback/route");
    const forged = new NextRequest("https://laptoprefix.in/api/google/oauth/callback?code=abc&state=evil", { headers: { cookie: "gbp_oauth_state=good" } });
    const res = await GET(forged);
    expect(res.headers.get("location")).toContain("gbp=error&reason=state_mismatch");
    expect(h.db.docs.has("serverSecrets/gbp")).toBe(false);

    const mismatch = new NextRequest("https://laptoprefix.in/api/google/oauth/callback?error=redirect_uri_mismatch&error_description=Bad+URI");
    const mRes = await GET(mismatch);
    expect(mRes.headers.get("location")).toContain("redirect_uri_mismatch");
  });

  it("callback stores the refresh token server-side and picks the only location", async () => {
    const google = fakeGoogle({
      "https://oauth2.googleapis.com/token": (_u, init) => {
        const body = new URLSearchParams(String(init?.body));
        if (body.get("grant_type") === "authorization_code") {
          expect(body.get("redirect_uri")).toBe("https://laptoprefix.in/api/google/oauth/callback");
          return json({ access_token: "at1", refresh_token: "rt-123", scope: "https://www.googleapis.com/auth/business.manage" });
        }
        return json({ access_token: "at2" });
      },
      "https://mybusinessaccountmanagement.googleapis.com/v1/accounts": () => json({ accounts: [{ name: "accounts/111", accountName: "Rajesh" }] }),
      "https://mybusinessbusinessinformation.googleapis.com/v1/accounts/111/locations": () => json({ locations: [{ name: "locations/222", title: "Rajesh Laptop Repairs", storefrontAddress: { addressLines: ["Main Rd"], locality: "Karimnagar" } }] }),
    });
    const r = await completeGbpOAuth("auth-code", { uid: "admin1", name: "Owner" }, google);
    expect(r.locations).toBe(1);
    const secret = h.db.docs.get("serverSecrets/gbp")!;
    expect(secret).toMatchObject({ refreshToken: "rt-123", accountId: "111", locationId: "222", locationTitle: "Rajesh Laptop Repairs" });
    expect((await resolveGbpConfig()).configured).toBe(true);
  });
});

describe("Sync Now / automatic sync", () => {
  beforeEach(() => {
    h.db.docs.set("serverSecrets/gbp", { refreshToken: "rt-123", accountId: "111", locationId: "222", locationTitle: "Rajesh Laptop Repairs" });
  });
  const tokenOk = () => json({ access_token: "at" });
  const base = "https://mybusiness.googleapis.com/v4/accounts/111/locations/222/reviews";

  it("pulls every page, keeps real ratings/names/replies, retries a temporary Google error", async () => {
    const google = fakeGoogle({
      "https://oauth2.googleapis.com/token": tokenOk,
      [base]: [
        () => new Response("unavailable", { status: 503 }),
        () => json({ reviews: [review("r1", "FIVE", "Fixed my hinge fast"), review("r22", "FOUR", "Good service", "Anil")], nextPageToken: "p2" }),
        (u) => {
          expect(u).toContain("pageToken=p2");
          return json({ reviews: [{ ...review("r333", "ONE", "Too slow"), reviewReply: { comment: "Sorry, we have improved.", updateTime: "2026-12-05T00:00:00Z" } }] });
        },
      ],
    });
    const r = await syncGoogleReviews(null, google);
    expect(r).toEqual({ synced: 3, removed: 0 });
    const pub = await listPublicReviews();
    expect(pub.source).toBe("google");
    expect(pub.reviews.map((x) => x.rating).sort()).toEqual([1, 4, 5]);
    expect(pub.reviews.find((x) => x.rating === 1)!.ownerReply?.text).toBe("Sorry, we have improved.");
    expect(pub.summary).toMatchObject({ count: 3, rated: 3, average: 3.3, distribution: [1, 0, 0, 1, 1] });
    expect(h.db.docs.get("reviewSync/status")).toMatchObject({ lastError: null, needsReconnect: false, imported: 3 });
  });

  it("hides reviews deleted on Google and shows them again if they return", async () => {
    const page = (ids: string[]) => () => json({ reviews: ids.map((id) => review(id, "FIVE", `text ${id}`)) });
    await syncGoogleReviews(null, fakeGoogle({ "https://oauth2.googleapis.com/token": tokenOk, [base]: page(["a1", "a22"]) }));
    const r2 = await syncGoogleReviews(null, fakeGoogle({ "https://oauth2.googleapis.com/token": tokenOk, [base]: page(["a1"]) }));
    expect(r2.removed).toBe(1);
    expect((await listPublicReviews()).reviews.map((x) => x.text)).toEqual(["text a1"]);
    await syncGoogleReviews(null, fakeGoogle({ "https://oauth2.googleapis.com/token": tokenOk, [base]: page(["a1", "a22"]) }));
    expect((await listPublicReviews()).reviews).toHaveLength(2);
  });

  it("once synced, the old imported reviews are not shown (no duplicates)", async () => {
    h.db.docs.set("googleReviews/hist1", { id: "hist1", source: "historical_import", reviewerName: "Ravi", rating: 5, text: "Fixed my hinge fast", hidden: false, publishedAt: null });
    expect((await listPublicReviews()).source).toBe("database");
    // Served from the 60-second cache until a sync clears it.
    expect(await listPublicReviews()).toBe(await listPublicReviews());
    await syncGoogleReviews(null, fakeGoogle({ "https://oauth2.googleapis.com/token": tokenOk, [base]: () => json({ reviews: [review("r1", "FIVE", "Fixed my hinge fast")] }) }));
    const pub = await listPublicReviews();
    expect(pub.reviews.map((x) => x.id)).toEqual(["gbp_r1"]);
  });

  it("revoked/expired access asks the owner to reconnect", async () => {
    const google = fakeGoogle({ "https://oauth2.googleapis.com/token": () => json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400) });
    await expect(syncGoogleReviews(null, google)).rejects.toThrow(/Connect Google/);
    expect(h.db.docs.get("reviewSync/status")).toMatchObject({ needsReconnect: true });
  });

  it("not connected: clear next step, no Google calls", async () => {
    h.db.docs.delete("serverSecrets/gbp");
    const google = fakeGoogle({});
    await expect(syncGoogleReviews(null, google)).rejects.toThrow(/Connect Google/);
    expect(google.calls).toEqual([]);
  });
});
