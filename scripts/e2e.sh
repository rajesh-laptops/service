#!/usr/bin/env bash
# Emulator-backed end-to-end tests: builds the web app against the Firebase emulators into a
# separate directory (.next-e2e), bootstraps an admin, and runs Playwright.
set -euo pipefail
cd "$(dirname "$0")/.."

export NEXT_DIST_DIR=.next-e2e
export NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true
export NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-lsc
export NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-lsc.appspot.com
export GCLOUD_PROJECT=demo-lsc

pnpm --filter @lsc/web exec next build

pnpm exec firebase emulators:exec --only auth,firestore,storage --project demo-lsc \
  "ADMIN_EMAIL=e2e-admin@local.test ADMIN_PASSWORD=E2eAdmin2026 ADMIN_NAME='E2E Admin' node scripts/run-ts.mjs scripts/bootstrap-admin.ts && pnpm --filter @lsc/web exec playwright test --trace off $*"
