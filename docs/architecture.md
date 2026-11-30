# Architecture

One integrated product: a public website, plus Admin, Staff, Dealer and Customer portals, on a single Firebase backend.

```
Browser (Next.js App Router, React 19)
  │  reads: Firestore real-time listeners  ── enforced by firestore.rules (custom claims)
  │  writes: POST /api/commands/{name}     ── never direct Firestore writes
  ▼
Next.js server (route handlers, Node runtime)
  │  /api/commands/[command]  → executeCommand()  (@lsc/server)
  │  /api/auth/session        → httpOnly session cookie for server-side portal guards
  │  /api/whatsapp/webhook    → Meta webhook (alternative to the Cloud Function)
  │  /api/invoices/[id]       → authorized invoice PDF download
  ▼
@lsc/server (Firebase Admin SDK)  ◄── also used by Cloud Functions
  │  command registry: auth → account status → role/permission → Zod → handler
  │  transactions: guarded state changes + audit log + timeline + notification outbox
  ▼
Firestore / Auth / Storage

Cloud Functions (2nd gen, asia-south1)
  whatsappWebhook            signed Meta webhook → messages, statuses, STOP/START consent
  onNotificationJobCreated   delivers each outbox job right after its transaction commits
  sweepNotifications         every 5 min: retries with backoff, recovers expired leases
  approvalReminders          daily: estimates awaiting a decision for more than 24 h
  rebuildAggregates          nightly: reconciles dashboard counters
```

## Workspace

| Package | Purpose |
| --- | --- |
| `apps/web` | Next.js app: public site, four portals, API routes |
| `functions` | Cloud Functions bundle (esbuild) built on `@lsc/server` |
| `packages/constants` | Roles, 33 permissions, statuses, events, ID prefixes, collections |
| `packages/shared-types` | Firestore document and API types |
| `packages/validation` | Zod schemas for every command (messages are i18n keys) |
| `packages/business-rules` | Pure rules: 30-status service lifecycle, money in paise, ledger, stock, attendance, WhatsApp eligibility |
| `packages/server` | Firebase Admin backend: commands, transactions, PDF invoices, WhatsApp Cloud API |

## Key decisions

- **Commands, not client writes.** Every mutation is a named server command with one Zod schema, a permission requirement and an audit entry. Firestore rules deny all client writes.
- **Real-time reads.** Portals subscribe to Firestore with queries the rules can prove safe, such as a customer reading `serviceJobs` where `customerId == myCid` and `dealerId == null`.
- **Guarded lifecycle.** `canTransitionService` enforces the transition graph and the business guards: intake, customer approval of an exact estimate version, passed testing and paid balance. An admin override needs a reason, is audited, and cannot skip the graph.
- **Money is integer paise.** Tax uses basis points with half-up rounding. Financial records are never deleted; corrections are reversals and adjustments.
- **Server-generated IDs.** IDs such as `BK-2026-000001` and `VAR-2026-000001` come from transactional counters, so they are unique under concurrency.
- **Transactional outbox.** A notification job is created in the same transaction as the business change, then delivered with leases and exponential backoff. The eligibility check covers automation toggle, consent, opt-out, configuration and an approved template. Delivery is never claimed until Meta accepts the message.
- **Dealer privacy.** Jobs that came from a dealer are invisible to end customers. The dealer price is billed to the dealer ledger on delivery.
- **i18n.** English, Telugu and Hindi dictionaries are compile-time checked for identical structure. WhatsApp templates exist per event and per language.
