import { describe, expect, it } from "vitest";
import {
  buildGbpAuthUrl,
  createGbpOAuthState,
  GBP_SCOPE,
  gbpDiagnostics,
  gbpRedirectUri,
  verifyGbpOAuthState,
} from "@lsc/server";

describe("Google Business Profile OAuth", () => {
  const env = { GBP_CLIENT_ID: "123.apps.googleusercontent.com", GBP_CLIENT_SECRET: "secret", NEXT_PUBLIC_APP_URL: "https://laptoprefix.in/" };

  it("uses the production callback as redirect URI (overridable)", () => {
    expect(gbpRedirectUri(env)).toBe("https://laptoprefix.in/api/google/oauth/callback");
    expect(gbpRedirectUri({ ...env, GBP_REDIRECT_URI: "https://x.test/cb" })).toBe("https://x.test/cb");
    expect(gbpRedirectUri({})).toBe("https://laptoprefix.in/api/google/oauth/callback");
  });

  it("normalizes www, http, missing scheme, trailing slashes, and quoted env vars to prevent redirect_uri_mismatch", () => {
    expect(gbpRedirectUri({ NEXT_PUBLIC_APP_URL: "https://www.laptoprefix.in/" })).toBe("https://laptoprefix.in/api/google/oauth/callback");
    expect(gbpRedirectUri({ NEXT_PUBLIC_APP_URL: "http://laptoprefix.in" })).toBe("https://laptoprefix.in/api/google/oauth/callback");
    expect(gbpRedirectUri({ NEXT_PUBLIC_APP_URL: "laptoprefix.in" })).toBe("https://laptoprefix.in/api/google/oauth/callback");
    expect(gbpRedirectUri({ GBP_REDIRECT_URI: ' "http://www.laptoprefix.in/api/google/oauth/callback/" \n' })).toBe("https://laptoprefix.in/api/google/oauth/callback");
  });

  it("asks for offline business.manage access with a state value", () => {
    const url = new URL(buildGbpAuthUrl("state-abc", env));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe(GBP_SCOPE);
    expect(GBP_SCOPE).toBe("https://www.googleapis.com/auth/business.manage");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("state")).toBe("state-abc");
    expect(url.searchParams.get("client_id")).toBe(env.GBP_CLIENT_ID);
    expect(url.searchParams.get("redirect_uri")).toBe("https://laptoprefix.in/api/google/oauth/callback");
    // The client secret must never appear in a browser URL.
    expect(url.toString()).not.toContain("secret");
  });

  it("binds HMAC state tokens to the redirect_uri and rejects tampering", () => {
    const uri = "https://laptoprefix.in/api/google/oauth/callback";
    const state = createGbpOAuthState(uri, env);
    expect(state.startsWith("v1.")).toBe(true);
    expect(verifyGbpOAuthState(state, state, uri, env)).toBe(true);
    expect(verifyGbpOAuthState(state, "other", uri, env)).toBe(false);
    expect(verifyGbpOAuthState(state, state, "https://evil.example/cb", env)).toBe(false);
  });

  it("reports non-secret OAuth diagnostics clearly", () => {
    const ok = gbpDiagnostics(env);
    expect(ok.matchesExpectedProduction).toBe(true);
    expect(ok.issues).toEqual([]);
    const missing = gbpDiagnostics({});
    expect(missing.clientSecretConfigured).toBe(false);
    expect(missing.issues.length).toBeGreaterThanOrEqual(2);
  });

  it("refuses to start without a client ID", () => {
    expect(() => buildGbpAuthUrl("s", {})).toThrow(/GBP_CLIENT_ID/);
  });
});
