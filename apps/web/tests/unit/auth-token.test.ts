import { afterEach, describe, expect, it, vi } from "vitest";
import { runCommand, setAuthTokenProvider } from "@/lib/api/client";

/** Regression: signed-in users were told "Please sign in" because some calls sent no token. */
const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

afterEach(() => {
  setAuthTokenProvider(null);
  vi.unstubAllGlobals();
});

describe("runCommand authentication", () => {
  it("attaches the signed-in user's token even when the caller passes none", async () => {
    setAuthTokenProvider(async () => "tok-1");
    const fetchMock = vi.fn(async () => reply({ ok: true, data: { done: true } }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await runCommand("setRepairStage", { serviceId: "x", stage: "ready" });
    expect(res.ok).toBe(true);
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok-1");
  });

  it("refreshes an expired token once instead of showing 'Please sign in'", async () => {
    const provider = vi.fn(async (force?: boolean) => (force ? "fresh" : "stale"));
    setAuthTokenProvider(provider);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ ok: false, error: { code: "UNAUTHENTICATED", message: "Please sign in to continue." } }))
      .mockResolvedValueOnce(reply({ ok: true, data: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await runCommand("createWalkInService", {});
    expect(res.ok).toBe(true);
    expect(provider).toHaveBeenLastCalledWith(true);
    const second = (fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1];
    expect((second.headers as Record<string, string>).Authorization).toBe("Bearer fresh");
  });

  it("sends public requests without a token when asked (null)", async () => {
    setAuthTokenProvider(async () => "tok-1");
    const fetchMock = vi.fn(async () => reply({ ok: true, data: null }));
    vi.stubGlobal("fetch", fetchMock);
    await runCommand("trackByRepairId", {}, null);
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers as Record<string, string>).not.toHaveProperty("Authorization");
  });

  it("does not loop when signed out", async () => {
    setAuthTokenProvider(async () => null);
    const fetchMock = vi.fn(async () => reply({ ok: false, error: { code: "UNAUTHENTICATED", message: "Please sign in to continue." } }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await runCommand("saveDigitalProfile", {});
    expect(res.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("language loading", () => {
  it("ships only English in the client bundle and loads Telugu/Hindi on demand", async () => {
    const { EN, loadDictionary } = await import("@/lib/i18n/client-dictionaries");
    expect(EN.app.name).toBeTruthy();
    const te = await loadDictionary("te");
    const hi = await loadDictionary("hi");
    expect(te).not.toBe(EN);
    expect(hi).not.toBe(EN);
    expect(await loadDictionary("en")).toBe(EN);
  });
});
