/**
 * Public Firebase web-app configuration for the `rajesh-laptop-service` project
 * (Firebase console → Project settings → Your apps → Web app).
 *
 * These values are NOT secrets: they are shipped to every browser by design and identify the
 * project. Access is protected by Firestore/Storage Security Rules, Auth authorized domains and
 * App Check. Committing them guarantees sign-in works on every machine and host even when
 * `NEXT_PUBLIC_FIREBASE_*` variables were not provided at build time. Any variable that IS set
 * overrides the value here (e.g. a staging project).
 *
 * Never put service-account keys, Meta tokens or other server secrets in this file.
 */
export const FIREBASE_WEB_DEFAULTS = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "AIzaSyALIgpJvjoVda4Qzf0LUcUdb8sB3Vabe5U",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "rajesh-laptop-service.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "rajesh-laptop-service",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "rajesh-laptop-service.firebasestorage.app",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "804456058317",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:804456058317:web:eae1caa74c1a5f4ca34884",
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: "G-S61VN9JSBT",
} as const;
