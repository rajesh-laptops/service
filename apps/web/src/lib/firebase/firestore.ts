/**
 * Firestore (≈160 KB gzipped) lives in its own module so signed-out website visitors, who only need
 * Firebase Auth to check for a session, never download it. Live data hooks import this.
 */
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { getFirebaseApp } from "./client";
import { getEmulatorEndpoints, markEmulatorConnected, shouldUseEmulators } from "./emulator";

export function getFirestoreDb(): Firestore {
  const db = getFirestore(getFirebaseApp());
  if (shouldUseEmulators() && markEmulatorConnected(db)) {
    const e = getEmulatorEndpoints();
    connectFirestoreEmulator(db, e.host, e.firestorePort);
  }
  return db;
}
