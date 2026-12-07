# Firestore data model

Collections from `COLLECTIONS` in `packages/constants`. Clients only read; every write is a server command.

| Collection | Key fields | Read access (rules) |
| --- | --- | --- |
| `users/{uid}` | role, status, permissions, customerId, dealerId, preferredLocale | self; admin, or staff with `users.manage` |
| `customerProfiles/{cid}` | name, phone (E.164), email, preferredLocale, whatsapp {consent, optedOut} (kept from earlier versions) | the linked customer; staff with `customers.view` |
| `staffProfiles/{uid}` | name, designation, phone, active jobs | staff, admin |
| `dealerProfiles/{did}` | code, business, owner, type, discount | the dealer; staff with `dealers.view` |
| `bookings/{id}` | code BK-…, customer, laptop, problemCategory, preferredDate/Slot, status (8) | customer by customerId; staff with `bookings.view` |
| `serviceJobs/{id}` | code VAR-…, source {type, refId}, customerId, dealerId, status (30), holdFromStatus, assignedTechnicianId, currentEstimateId, finance {chargesTotalPaise, netPaidPaise, invoiceId}, warranty | customer (dealerId == null); dealer by dealerId; assigned technician; `services.viewAll` |
| `serviceJobs/{id}/timeline` | type, from/to status, message, visibility (customer/internal), customerId, dealerId | customer-visible entries for the owner; staff |
| `serviceJobs/{id}/internalNotes` | text, author | staff only |
| `serviceIntake/{serviceId}` | condition checklist, accessories, photos, acknowledgement | staff |
| `diagnoses/{id}` | findings, rootCause, recommended, labour hours | staff |
| `estimates/{id}` | serviceId, version, lines, totals (paise), status, validUntil | owner customer or dealer; staff |
| `estimateApprovals/{id}` | estimateId, version, decision, channel, actor | staff |
| `dealerSubmissions/{id}` | code DL-…, dealerId, laptop, end customer, media, status (8), serviceId | the dealer; staff |
| `dealerTransactions/{id}` | dealerId, type (CHARGE/PAYMENT/SETTLEMENT/ADJUSTMENT/REFUND), amountPaise, balanceAfterPaise | the dealer; staff |
| `payments/{id}` | code PAY-…, serviceId, customerId, dealerId, type (PAYMENT/REFUND/REVERSAL), method, amountPaise, reversedBy | owner; `payments.view` |
| `invoices/{id}` | code INV-…, serviceId, lines, totals, storagePath | owner; `invoices.view` (PDF only via the API) |
| `inventoryItems`, `inventoryTransactions`, `suppliers`, `partsUsage` | stock, reserved, minStock, prices in paise; append-only movements | `inventory.view` |
| `attendance/{uid_date}`, `leaveRequests` | check-in/out, late, worked minutes; leave status | self; `attendance.manage` |
| `whatsappConversations`, `whatsappMessages`, `whatsappTemplates`, `whatsappWebhookEvents` | **Legacy** (old Cloud API). Kept as history, no longer read or written | none |
| `notificationJobs` | **Legacy** WhatsApp outbox. Kept as history, no longer written | none |
| `businessSettings/main.whatsappTemplates` | the four Click-to-Chat templates (received, repaired, ready, delivered) | admin/staff read; `whatsapp.manage` edits via command |
| `idCounters/repairId` | last Repair ID number (RLR-101, RLR-102, …), advanced in a transaction | server only |
| `notifications` | in-app notifications by recipientUid or recipientRole | recipient |
| `auditLogs`, `securityEvents` | actor, action, entity, before/after summary | admin (`audit.view`) |
| `invitations` | sha256(token), uid, expiresAt, used | none (server only) |
| `businessSettings/main` | profile, workingHours, holidays, booking, finance, numbering, warranty, automation | staff; public profile via `getPublicBusinessProfile` |
| `idCounters`, `idempotencyKeys`, `rateLimits` | infrastructure | none |
| `dashboardAggregates/summary`, `daily-YYYY-MM-DD` | status counts, collections and refunds in paise | staff with `dashboard.view` |

Composite indexes are in `firebase/firestore.indexes.json`.
