import { defineConfig } from "vitest/config";

// Integration tests run against the Firebase Emulator Suite:
//   pnpm --filter @lsc/server test:emulators
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
