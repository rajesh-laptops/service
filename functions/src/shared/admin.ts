import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

/** Lazy singleton — Cloud Functions provides credentials automatically. */
export function db(): Firestore {
  if (getApps().length === 0) initializeApp();
  return getFirestore();
}
