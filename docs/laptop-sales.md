# Dealer laptop sales & promotion (Module A)

Dealers advertise new, second-hand and refurbished laptops on the public website. Customers contact the dealer by phone or WhatsApp, or send an enquiry. **There is no cart, checkout, reservation, order, booking or online payment**, and nothing in this module touches repair records (Module B).

## Lifecycle

```
DRAFT ──submit──▶ PENDING_APPROVAL ──approve──▶ APPROVED (+ published)
  ▲                    │      │                     │
  └──── edit ◀─ REJECTED  CHANGES_REQUESTED          │ customer-facing edit
         (reason required)  (reason required)        ▼
                                              PENDING_APPROVAL (re-approval, hidden)
Any state ──archive──▶ ARCHIVED (read-only)
```

- A listing is **public** only when `APPROVED` + `published` + `available` (`isProductPublic`, stored as `isPublic`).
- Availability is separate: `available` / `unavailable` / `sold`. **Sold is final**; history and enquiries are kept. To relist, use *Duplicate as draft*.
- **Re-approval policy:** editing an approved listing's title, brand, model, category, condition, descriptions, specs, photos, prices, offer, warranty or return policy sends it back to `PENDING_APPROVAL` and hides it. Quantity and the "negotiable" flag can change freely.
- Only staff with `dealers.manage` (or admins) can approve, reject, request changes, publish or unpublish. Dealers can never call these commands.
- Every action is written to `auditLogs` and to the listing's dealer-visible `history` sub-collection. The dealer gets an in-app notification on review decisions.

## Data

| Collection | Written by | Readable by |
| --- | --- | --- |
| `dealerProducts/{id}` (+ `history/`) | server commands only | owning dealer (`did` claim), staff with `dealers.view` |
| `productEnquiries/{id}` (+ `history/`) | server commands only | owning dealer, staff with `dealers.view` |
| `productEvents/{id}` | server only | nobody (de-dup keys) |

Listing ids are generated in the dealer's browser (20-char Firestore-style) so photos can be uploaded before the first save. The server rejects an id that already exists, and any image path outside `dealers/{callerDealerId}/products/{productId}/`.

Photos live in Firebase Storage under `dealers/{dealerId}/products/{productId}/`. Only the owning dealer can upload: JPEG/PNG/WebP, ≤ 5 MB, no overwrite. A photo is world-readable only while its listing is public. This uses a cross-service rule (`firestore.get` in `storage.rules`). **On first deploy, accept the Firebase console prompt that lets Storage rules read Firestore.**

## Commands

Public: `listPublicProducts`, `getPublicProduct`, `recordProductEvent`, `submitProductEnquiry`.
Dealer: `saveDealerProduct`, `submitDealerProduct`, `duplicateDealerProduct`.
Dealer (own) or `dealers.manage`: `setDealerProductAvailability`, `archiveDealerProduct`, `updateProductEnquiry`.
`dealers.manage`: `reviewDealerProduct`, `setDealerProductPublication`.

## Analytics and abuse protection

- Views, WhatsApp clicks and call clicks are counted **once per browser per listing per India calendar day**. The browser id is random, kept in `localStorage`, and stored only as a hash. A click is never reported as a conversation.
- Enquiries are rate-limited (6 per IP per hour; 3 per phone number per listing per day), idempotent per request id, and protected by a honeypot field.
- "Converted" on an enquiry is what the dealer reports. It is not a verified sale.

## Public catalogue

`/laptops`, `/laptops/new`, `/laptops/second-hand`, `/laptops/refurbished`, `/laptops/[slug]`. The grid is built from a snapshot of up to 500 public listings, cached for 20 s per server instance (and cleared on that instance when a listing changes), then filtered in memory. Detail pages always read fresh, so a sold laptop shows as sold immediately. If the catalogue grows past ~500 live listings, move filtering into indexed Firestore queries.

The shop's own `/refurbished` page and the dealer B2B catalogue (`/dealer/catalogue`, `dealerOrders`) are unchanged and separate.

## Not in this release

Dealer analytics page (`/dealer/analytics`), dealer settings/notification preferences (`/dealer/settings`, `/dealer/notifications`), admin category management and listing reports, and WhatsApp template notifications to dealers (in-app only for now).
