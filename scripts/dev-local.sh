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

npx firebase emulators:start --only auth,firestore,storage --project demo-lsc &
EMU=$!
trap 'kill $EMU 2>/dev/null || true' EXIT
until curl -sf http://127.0.0.1:8080 >/dev/null; do sleep 1; done

# Emulator-only admin. No default password: one is generated unless ADMIN_PASSWORD is provided.
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@local.test}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-$(node -e "process.stdout.write(require('crypto').randomBytes(9).toString('base64url')+'9a')")}"
if ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" ADMIN_NAME="${ADMIN_NAME:-Local Admin}" node scripts/run-ts.mjs scripts/bootstrap-admin.ts; then
  echo "Local emulator admin: $ADMIN_EMAIL / $ADMIN_PASSWORD"
fi

npm run dev --workspace=apps/web
