import { describe, expect, it } from "vitest";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";
import { clientEnv, readClientEnv } from "@/lib/env/client-env";
import { getFirebaseClientConfig } from "@/lib/firebase/config";

describe("client environment", () => {
  it("one malformed variable no longer discards the Firebase configuration", () => {
    const env = readClientEnv({ NEXT_PUBLIC_APP_ENV: "prod", NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "False", NEXT_PUBLIC_FIREBASE_API_KEY: "k", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "p" });
    expect(env.NEXT_PUBLIC_APP_ENV).toBe("production");
    expect(env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS).toBe(false);
    expect(env.NEXT_PUBLIC_FIREBASE_API_KEY).toBe("k");
  });

  it("falls back to the committed public web config so sign-in is always configured", () => {
    expect(getFirebaseClientConfig(clientEnv).configured).toBe(true);
    expect(clientEnv.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_PROJECT_ID).toBeTruthy();
  });

  it("reports exactly which variables are missing", () => {
    const r = getFirebaseClientConfig(readClientEnv({ NEXT_PUBLIC_FIREBASE_API_KEY: "k" }));
    expect(r.configured).toBe(false);
    if (!r.configured) expect(r.missing).toContain("NEXT_PUBLIC_FIREBASE_APP_ID");
  });
});
