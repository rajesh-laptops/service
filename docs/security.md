# Security

## Authentication
- **Admin / Staff / Dealer:** email and password. Staff and dealers are created by an admin and activate through a one-time invitation link. Only the SHA-256 hash of the token is stored, and the link expires in 7 days.
- **Customer:** phone OTP (Firebase Auth). On first sign-in the account links to the customer profile with the same phone number.
- **First admin:** `pnpm bootstrap:admin`. It refuses to run once any admin exists.
- **Sessions:** an ID token is exchanged for an httpOnly, SameSite=Lax `__session` cookie (5 days) only if the sign-in happened within the last 10 minutes. Portal layouts verify the cookie on the server with a revocation check before rendering.
- Suspending or deactivating a user revokes their refresh tokens. The last active admin cannot be suspended.

## Authorization
- Custom claims `{role, st, perms, cid, did}` are set only by the server. Every command re-loads the user document, so a suspended account is blocked immediately.
- There are 33 granular permissions for staff, and admins hold all of them. Staff can act only on jobs assigned to them unless they have `services.viewAll`.
- `firebase/firestore.rules` and `firebase/storage.rules` deny by default and **deny every client write**. Reads are scoped by role, ownership and visibility. The emulator tests in `packages/server/tests/rules.test.ts` cover these rules.

## Data integrity
- Every change goes through a transaction that validates the state machine, writes an audit log entry and a timeline entry, and queues notifications atomically.
- Money is integer paise. Payments are idempotent through client request IDs. Refunds are capped at the net amount paid. Financial records are never deleted, only reversed.
- Rate limits apply to public booking, tracking and contact endpoints. Tracking returns the same answer for "not found" and "wrong phone".

## Secrets
- Browser code only ever sees `NEXT_PUBLIC_FIREBASE_*`, which is public web configuration. Admin credentials and Meta tokens are server environment variables or Secret Manager secrets. They are never stored in Firestore, localStorage or the client bundle.
- WhatsApp uses Click-to-Chat links only: no tokens, webhooks or Meta credentials exist in the app. Phone numbers are validated before a link is built, and the message is URL-encoded with `encodeURIComponent`.
- CSV exports neutralise spreadsheet formula injection. Security headers include HSTS, frame denial, nosniff and a Permissions-Policy.
