# Architecture

## Monorepo layout

```
apps/web            Next.js 16 App Router admin application (+ future staff/dealer/customer portals)
apps/android        Placeholder for the native Android app (same backend)
functions           Firebase Cloud Functions (2nd gen, asia-south1) — WhatsApp webhook boundary, future triggers
packages/constants        Enumerations, collection names, defaults (persisted values — append only)
packages/shared-types     Firestore document & API contracts (`ApiResponse<T>`, `ServiceJob`, …)
packages/validation       Zod schemas shared by forms and server handlers (messages are i18n keys)
packages/business-rules   Pure logic: status state machines, role → permission matrix, masking
firebase            Security rules and indexes
docs                Architecture, database, security, design system
```

Shared packages ship TypeScript source; Next compiles them via `transpilePackages`, and Cloud Functions bundle them with esbuild (`functions/build.mjs`) so deployments never depend on workspace links.

## Web application layers

```
app/                 Routes only: metadata, params, redirects. No business logic.
features/<module>/
  api/               Repositories & mutations — the ONLY place that talks to Firebase / API routes
  model/             Pure filtering / aggregation logic (unit tested)
  components/        Screens composed from shared components
components/          Reusable UI: ui (shadcn/Radix primitives), layouts, navigation, data-table,
                     forms, dialogs, feedback, dashboard, whatsapp
lib/                 firebase (client/admin/emulator/config), env, api (server envelope + client),
                     auth, i18n, theme, logging, errors, data (async resource hook), utils (format)
config/              Navigation, section registries, status → tone mapping
```

ESLint enforces that `components/**` and route files cannot import `firebase/*` or `firebase-admin`.

## Request flow for privileged writes

```
Form (React Hook Form + Zod)  →  feature mutation (apiRequest)  →  /api/... route handler
  withApiHandler: request id, structured log, AppError → ApiResponse<T>
  requirePermission(req, "<permission>"):  Bearer Firebase ID token → verifyIdToken → role claim → can()
  parseJsonBody(req, sharedSchema)        :  server-side validation with the same Zod schema
  Admin SDK write                          :  Firestore (rules deny client writes)
```

Phase 1 has no sign-in, so these routes correctly return `401 UNAUTHENTICATED`, and the UI reports
"Not saved" — never a fake success.

## Data sources

Every list screen loads through a repository with an explicit `DataSource`:

- `live` — Firestore (Phase 1: collections are empty and rules-locked, so screens show zero-data states)
- `demo` — clearly-labelled sample records generated in the browser (`features/demo/data.ts`), shown only
  when an admin enables **Demo preview**; nothing is written anywhere.

## Phase roadmap

| Phase | Scope                                                                                                             |
| ----- | ----------------------------------------------------------------------------------------------------------------- |
| 1     | Foundation, design system, admin shell, 8 admin screens, Firebase foundation, i18n, tests                         |
| 2     | Authentication & roles (custom claims), staff/dealer/customer records, business settings persistence, logo upload |
| 3     | Bookings & service-job workflows, status timeline, service calendar, activity logs                                |
| 4     | WhatsApp Cloud API: sending, templates sync, inbox, automation, delivery tracking                                 |
| 5     | Dealer portal, customer tracking portal (PWA), finance & settlements, attendance, inventory                       |
| 6     | Reports, Android app                                                                                              |
