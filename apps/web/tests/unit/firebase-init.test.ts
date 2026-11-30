import { deleteApp, getApps } from "firebase-admin/app";
import { getApps as getClientApps } from "firebase/app";
import { readClientEnv } from "@/lib/env/client-env";
import { parseServerEnv } from "@/lib/env/server-env";
import { getAdminApp, isAdminConfigured, resolveAdminConfig } from "@/lib/firebase/admin";
import {
  EMULATOR_PROJECT_ID,
  getFirebaseClientConfig,
  REQUIRED_FIREBASE_CLIENT_KEYS,
} from "@/lib/firebase/config";
import { getFirebaseApp } from "@/lib/firebase/client";
import { EMULATOR_PORTS, getEmulatorEndpoints } from "@/lib/firebase/emulator";
import { isAppError } from "@/lib/errors";
import firebaseJson from "../../../../firebase.json";

const FULL = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "lsc-test.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "lsc-test",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "lsc-test.appspot.com",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "123",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:123:web:abc",
};

describe("Firebase client configuration", () => {
  it("reports every missing variable instead of crashing", () => {
    const r = getFirebaseClientConfig(readClientEnv({}));
    expect(r.configured).toBe(false);
    if (!r.configured)
      expect([...r.missing].sort()).toEqual([...REQUIRED_FIREBASE_CLIENT_KEYS].sort());
  });
  it("builds options when fully configured", () => {
    const r = getFirebaseClientConfig(readClientEnv(FULL));
    expect(r.configured).toBe(true);
    if (r.configured) expect(r.options.projectId).toBe("lsc-test");
  });
  it("uses a demo project for the emulator without real credentials", () => {
    const r = getFirebaseClientConfig(
      readClientEnv({ NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true" }),
    );
    expect(r.configured && r.projectId).toBe(EMULATOR_PROJECT_ID);
  });
  it("falls back to safe defaults for invalid env values", () => {
    expect(readClientEnv({ NEXT_PUBLIC_APP_ENV: "nonsense" }).NEXT_PUBLIC_APP_ENV).toBe(
      "development",
    );
  });
  it("throws a NOT_CONFIGURED AppError and creates no app when unconfigured", () => {
    let error: unknown;
    try {
      getFirebaseApp();
    } catch (e) {
      error = e;
    }
    expect(isAppError(error) && error.code).toBe("NOT_CONFIGURED");
    expect(getClientApps()).toHaveLength(0);
  });
  it("emulator ports match firebase.json", () => {
    expect(firebaseJson.emulators.auth.port).toBe(EMULATOR_PORTS.auth);
    expect(firebaseJson.emulators.firestore.port).toBe(EMULATOR_PORTS.firestore);
    expect(firebaseJson.emulators.storage.port).toBe(EMULATOR_PORTS.storage);
    expect(getEmulatorEndpoints("localhost").firestorePort).toBe(8080);
  });
});

describe("Firebase Admin configuration", () => {
  afterEach(async () => {
    await Promise.all(getApps().map((a) => deleteApp(a)));
  });
  it("is not configured without credentials", () => {
    expect(isAdminConfigured(parseServerEnv({}))).toBe(false);
  });
  it("detects credential sources in priority order", () => {
    expect(
      resolveAdminConfig(parseServerEnv({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" })),
    ).toMatchObject({ configured: true, source: "emulator" });
    expect(
      resolveAdminConfig(parseServerEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: "{}" })),
    ).toMatchObject({ source: "service-account-json" });
    expect(
      resolveAdminConfig(
        parseServerEnv({
          FIREBASE_ADMIN_PROJECT_ID: "p",
          FIREBASE_ADMIN_CLIENT_EMAIL: "e",
          FIREBASE_ADMIN_PRIVATE_KEY: "k",
        }),
      ),
    ).toMatchObject({ source: "service-account-fields" });
    expect(resolveAdminConfig(parseServerEnv({ GOOGLE_CLOUD_PROJECT: "p" }))).toMatchObject({
      source: "application-default",
    });
  });
  it("throws NOT_CONFIGURED when initializing without credentials", () => {
    expect(() => getAdminApp(parseServerEnv({}))).toThrowError(/Firebase Admin credentials/);
  });
  it("initializes a single named app instance (safe singleton)", () => {
    const env = parseServerEnv({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" });
    const a = getAdminApp(env);
    const b = getAdminApp(env);
    expect(a).toBe(b);
    expect(getApps()).toHaveLength(1);
    expect(a.options.projectId).toBe(EMULATOR_PROJECT_ID);
  });
});
