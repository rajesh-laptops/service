# Firestore data model

Types live in [`packages/shared-types`](../../packages/shared-types/src/index.ts); collection names in
[`packages/constants`](../../packages/constants/src/index.ts). **No production data is created in Phase 1.**

| Collection                     | Document                                    | Written by                   | Read by                                |
| ------------------------------ | ------------------------------------------- | ---------------------------- | -------------------------------------- |
| `users/{uid}`                  | `UserProfile` (role mirror, locale, status) | Server                       | Admin, self                            |
| `customers/{id}`               | `Customer`                                  | Server                       | Admin, Staff, the customer (linked)    |
| `staff/{id}`                   | `StaffMember`                               | Server (admin-only endpoint) | Admin                                  |
| `dealers/{id}`                 | `Dealer`                                    | Server                       | Admin, the dealer (linked)             |
| `bookings/{id}`                | `Booking`                                   | Server                       | Admin, Staff                           |
| `serviceJobs/{id}`             | `ServiceJob`                                | Server                       | Admin, Staff, owning dealer / customer |
| `serviceJobs/{id}/events/{id}` | `ServiceJobEvent` (immutable timeline)      | Server                       | Admin, Staff                           |
| `whatsappMessages/{id}`        | `WhatsAppMessage` (no secrets)              | Functions                    | Admin                                  |
| `whatsappTemplates/{id}`       | `WhatsAppTemplate`                          | Functions (sync from Meta)   | Admin                                  |
| `whatsappWebhookEvents/{id}`   | webhook metadata                            | Functions                    | Admin                                  |
| `automationRules/{id}`         | `AutomationRule`                            | Server                       | Admin                                  |
| `activityLogs/{id}`            | `ActivityLogEntry`                          | Server / Functions           | Admin                                  |
| `settings/businessProfile`     | `BusinessProfile`                           | Server                       | Admin                                  |
| `settings/whatsapp`            | `WhatsAppPublicConfig`                      | Server                       | Admin                                  |
| `counters/{name}`              | sequence counters for display ids           | Server (transactions)        | —                                      |

## Conventions

- Money: integer **paise** (`MoneyPaise`). Display with `formatCurrency` (INR, Indian grouping).
- Time: Firestore `Timestamp`; ISO-8601 strings at API boundaries; display in **Asia/Kolkata**.
- Phone: E.164 `+91XXXXXXXXXX` (normalized by `indianMobileSchema`).
- Human-readable ids: `SRV-2026-000123`, `BKG-…`, `CUS-…`, `DLR-…`, `STF-…` (allocated in transactions).
- Status enums are append-only; transitions validated by `@lsc/business-rules` on the server.
- Denormalize display fields (`customerName`, `assignedTechnicianName`) on jobs for list queries.

## Indexes

Composite indexes for the planned filtered list queries are declared in
[`firebase/firestore.indexes.json`](../../firebase/firestore.indexes.json) (status + date, technician
workload, dealer submissions, customer history, message status, activity type).
