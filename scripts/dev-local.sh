#!/usr/bin/env bash
# Full local stack with no cloud credentials: Firebase emulators (Auth, Firestore, Storage),
# a first admin account, and the Next.js dev server wired to the emulators.
set -euo pipefail
cd "$(dirname "$0")/.."

export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199
export GCLOUD_PROJECT=demo-lsc
export NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true
export NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-lsc

pnpm exec firebase emulators:start --only auth,firestore,storage --project demo-lsc &
EMU=$!
trap 'kill $EMU 2>/dev/null || true' EXIT
until curl -sf http://127.0.0.1:8080 >/dev/null; do sleep 1; done

ADMIN_EMAIL="${ADMIN_EMAIL:-admin@local.test}" ADMIN_PASSWORD="${ADMIN_PASSWORD:-LocalAdmin2026}" ADMIN_NAME="${ADMIN_NAME:-Local Admin}" \
  node scripts/run-ts.mjs scripts/bootstrap-admin.ts || true

pnpm --filter @lsc/web dev
