import { connectAuthEmulator, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, type Firestore } from "firebase/firestore";
import { connectStorageEmulator, type FirebaseStorage } from "firebase/storage";
import { clientEnv } from "@/lib/env/client-env";
import type { EmulatorEndpoints } from "./types";

/** Ports must match firebase.json → emulators. */
export const EMULATOR_PORTS = {
  auth: 9099,
  firestore: 8080,
  storage: 9199,
  functions: 5001,
  ui: 4000,
} as const;

export function getEmulatorEndpoints(
  host = clientEnv.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST,
): EmulatorEndpoints {
  return {
    host,
    authPort: EMULATOR_PORTS.auth,
    firestorePort: EMULATOR_PORTS.firestore,
    storagePort: EMULATOR_PORTS.storage,
    functionsPort: EMULATOR_PORTS.functions,
  };
}

export function shouldUseEmulators(): boolean {
  return clientEnv.NEXT_PUBLIC_USE_FIREBASE_EMULATORS;
}

// Track connected instances so hot reloads / repeated calls never connect twice
// (the SDK throws if an emulator is connected after first use).
const connected = new WeakSet<object>();

export function connectAuthToEmulator(auth: Auth, endpoints = getEmulatorEndpoints()): void {
  if (connected.has(auth)) return;
  connectAuthEmulator(auth, `http://${endpoints.host}:${endpoints.authPort}`, {
    disableWarnings: true,
  });
  connected.add(auth);
}

export function connectFirestoreToEmulator(
  db: Firestore,
  endpoints = getEmulatorEndpoints(),
): void {
  if (connected.has(db)) return;
  connectFirestoreEmulator(db, endpoints.host, endpoints.firestorePort);
  connected.add(db);
}

export function connectStorageToEmulator(
  storage: FirebaseStorage,
  endpoints = getEmulatorEndpoints(),
): void {
  if (connected.has(storage)) return;
  connectStorageEmulator(storage, endpoints.host, endpoints.storagePort);
  connected.add(storage);
}
