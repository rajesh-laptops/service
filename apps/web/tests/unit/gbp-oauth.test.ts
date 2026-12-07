import { describe, expect, it } from "vitest";
import { buildGbpAuthUrl, GBP_SCOPE, gbpRedirectUri } from "@lsc/server";

describe("Google Business Profile OAuth", () => {
  const env = { GBP_CLIENT_ID: "123.apps.googleusercontent.com", GBP_CLIENT_SECRET: "secret", NEXT_PUBLIC_APP_URL: "https://laptoprefix.in/" };

  it("uses the production callback as redirect URI (overridable)", () => {
    expect(gbpRedirectUri(env)).toBe("https://laptoprefix.in/api/google/oauth/callback");
    expect(gbpRedirectUri({ ...env, GBP_REDIRECT_URI: "https://x.test/cb" })).toBe("https://x.test/cb");
    expect(gbpRedirectUri({})).toBe("https://laptoprefix.in/api/google/oauth/callback");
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

  it("refuses to start without a client ID", () => {
    expect(() => buildGbpAuthUrl("s", {})).toThrow(/GBP_CLIENT_ID/);
  });
});
