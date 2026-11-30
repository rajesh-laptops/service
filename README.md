# Laptop Service Center Management Platform

Centralized laptop-repair management for one main service center and its external dealers.
Roles: **Admin, Staff, Dealer, Customer**. Backend: **Firebase**. Messaging: **Meta WhatsApp Business
Cloud API**. Languages: **English, Telugu, Hindi**. Currency **INR**, timezone **Asia/Kolkata**.

> **Status: Phase 1 — Foundation, design system & Admin application.**
> Business workflows (auth, bookings, service jobs, WhatsApp sending) arrive in later phases; every
> not-yet-implemented capability is labelled in the UI with its phase. See
> [docs/architecture](docs/architecture/README.md#phase-roadmap).

## Requirements

- Node.js **22+**
- pnpm **10+** (`corepack enable`)
- Optional: Firebase CLI + Java 21 for the Emulator Suite (`npm i -g firebase-tools`)

## Quick start

```bash
pnpm install
cp .env.example apps/web/.env.local   # optional — the app runs without Firebase credentials
pnpm dev                              # http://localhost:3000  → redirects to /admin/dashboard
```

Without credentials the app runs fully: lists show honest zero-data states, the WhatsApp Center shows
"Not configured", and Settings → Integrations shows which variables are missing. Toggle **Demo preview**
(page header) to review layouts with clearly-labelled sample records that are never persisted.

## Scripts (run from the repository root)

| Command          | What it does                                                                 |
| ---------------- | ---------------------------------------------------------------------------- |
| `pnpm dev`       | Next.js dev server on port 3000                                              |
| `pnpm build`     | Production build of the web app + Cloud Functions bundle                     |
| `pnpm start`     | Serve the production build on port 3000                                      |
| `pnpm typecheck` | Strict TypeScript across all workspaces                                      |
| `pnpm lint`      | ESLint (zero warnings allowed)                                               |
| `pnpm test`      | Vitest unit + component tests                                                |
| `pnpm test:e2e`  | Playwright end-to-end tests (desktop + Pixel 7) against the production build |
| `pnpm check`     | typecheck → lint → test → build                                              |
| `pnpm format`    | Prettier                                                                     |
| `pnpm emulators` | Firebase Emulator Suite (project `demo-lsc`)                                 |

End-to-end tests run against a production build. Build with demo preview enabled first:

```bash
NEXT_PUBLIC_ENABLE_DEMO_PREVIEW=true pnpm --filter @lsc/web build
pnpm test:e2e
```

## Firebase setup

1. Create a Firebase project; enable Authentication, Firestore, Storage, Functions (Blaze plan).
2. Copy the web app config into `NEXT_PUBLIC_FIREBASE_*` (see [.env.example](.env.example)).
3. Provide Admin credentials to the **server only**: `FIREBASE_SERVICE_ACCOUNT_JSON`, or the three
   `FIREBASE_ADMIN_*` fields, or Application Default Credentials (`GOOGLE_CLOUD_PROJECT`) on GCP.
4. Deploy rules and indexes: `firebase deploy --only firestore,storage --project <id>`.
5. Functions secrets: `firebase functions:secrets:set WHATSAPP_APP_SECRET` (and `WHATSAPP_WEBHOOK_VERIFY_TOKEN`),
   then `firebase deploy --only functions`.

### Emulators

```bash
pnpm emulators                                   # Auth 9099 · Firestore 8080 · Storage 9199 · Functions 5001 · UI 4000
NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true pnpm dev  # web SDK connects to the emulators
```

## Repository layout

```
apps/web           Next.js admin app (App Router, TypeScript strict, Tailwind v4, shadcn/Radix)
apps/android       Notes for the future native app (same backend)
functions          Cloud Functions (WhatsApp webhook boundary, health)
packages/*         constants · shared-types · validation · business-rules (shared by all clients)
firebase           firestore.rules · storage.rules · firestore.indexes.json
docs               architecture · database · security · design-system
```

Tests live with the app they exercise: `apps/web/tests/{unit,integration,e2e}` (unit tests also cover the
shared packages and the Cloud Functions signature verification).

## Phase 1 screens

`/admin/dashboard` · `/admin/services` · `/admin/bookings` · `/admin/customers` (+ profile) ·
`/admin/staff` · `/admin/dealers` · `/admin/whatsapp/*` (9 sections) · `/admin/settings/*` (9 sections).
Calendar, Attendance, Finance, Inventory, Reports and Activity Logs show coming-soon states with their phase.

## Security

Deny-by-default rules, roles from custom claims only, server-side validation on every privileged route,
secrets server-only, WhatsApp tokens never in the browser. Details: [docs/security](docs/security/README.md).
