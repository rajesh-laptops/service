import type { FirebaseOptions } from "firebase/app";

export type FirebaseClientConfigResult =
  | { configured: true; options: FirebaseOptions; projectId: string }
  | { configured: false; missing: readonly string[] };

export type FirebaseAdminCredentialSource =
  "service-account-json" | "service-account-fields" | "application-default" | "emulator";

export type FirebaseAdminConfigResult =
  | { configured: true; source: FirebaseAdminCredentialSource; projectId: string | undefined }
  | { configured: false; reason: string };

export interface EmulatorEndpoints {
  host: string;
  authPort: number;
  firestorePort: number;
  storagePort: number;
  functionsPort: number;
}
