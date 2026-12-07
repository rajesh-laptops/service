# Rajesh Laptop Repairs: service platform

A complete laptop-repair platform: a public website with slot booking and repair tracking, plus three secure portals (**Admin, Staff, Dealer**) on Firebase. Customers need no account. Customer updates go out through WhatsApp Click-to-Chat (wa.me): the shop opens WhatsApp with a ready message and presses Send — no WhatsApp Business API, Meta tokens or webhooks. English, Telugu and Hindi.

## What's inside

- **Public site:** landing page, services, about, contact, slot booking with live availability, repair tracking, privacy policy and terms.
- **Admin:** dashboard, bookings, calendar, services with the full job workspace, customers, estimates, payments, invoices (PDF), inventory, staff, users, roles and permissions, dealers and their ledgers, attendance, WhatsApp message templates (Click-to-Chat), reports (CSV), activity logs and settings.
- **Staff:** assigned jobs, diagnosis, estimate, repair, testing and parts queues, the job workspace, attendance and leave.
- **Dealer:** submit laptops (photos and voice note), submissions and progress, estimate approval, charges, payments and settlements.
- **Customers (no accounts):** booking, enquiries, and Google (Gmail)-verified tracking with estimate approval and invoice download on `/track`. Google reviews appear on the home page and on `/reviews`.
- **Backend:** 71 audited server commands, the 30-status service lifecycle with guards, money in integer paise, concurrency-safe IDs, a transactional notification outbox, deny-by-default Firestore and Storage rules, and Cloud Functions for the webhook, delivery and schedules.

See [docs/architecture.md](docs/architecture.md) and, for dealer laptop sales, [docs/laptop-sales.md](docs/laptop-sales.md).

## Requirements
Node.js 22+, pnpm 10+ (`corepack enable`), Java 21 for the Firebase emulators.

## Quick start (local, no cloud credentials)
```bash
pnpm install
pnpm dev:local      # emulators + admin@local.test (password from ADMIN_PASSWORD or the dev default) + http://localhost:3000
```

## Against the real Firebase project
```bash
cp .env.example apps/web/.env.local   # fill in values (never commit)
pnpm bootstrap:admin                  # once
pnpm dev
```
Setup guides: [Firebase](docs/firebase-setup.md) · [Reviews](docs/reviews.md) · [WhatsApp](docs/whatsapp-click-to-chat.md) · [Deployment](docs/deployment.md) · [User guide](docs/user-guide.md) · [Security](docs/security.md) · [Data model](docs/database-schema.md)

## Scripts
| Command | Purpose |
| --- | --- |
| `pnpm dev` / `pnpm dev:local` | Dev server (real project / emulators) |
| `pnpm build` | Web production build + Cloud Functions bundle |
| `pnpm typecheck`, `pnpm lint` | Strict TypeScript, ESLint with zero warnings |
| `pnpm test` | Unit and component tests (rules, validation, i18n parity, CSV, UI) |
| `pnpm test:integration` | Emulator tests: full service lifecycle and security rules |
| `pnpm test:e2e` | Emulator-backed Playwright tests on a production build |
| `pnpm bootstrap:admin` | Create the first administrator |
| `pnpm reviews:import <pdf>` | Extract Google reviews from the supplied PDF |
