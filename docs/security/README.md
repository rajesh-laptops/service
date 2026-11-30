# Security model

## Principles

1. **Deny by default** — `firebase/firestore.rules` and `firebase/storage.rules` end with a catch-all deny.
   No client writes are allowed anywhere in Phase 1; privileged writes go through server code.
2. **Roles from custom claims only** — `request.auth.token.role` is set by trusted server code.
   Users can never assign roles. `linkedRecordId` scopes dealers/customers to their own records.
3. **Server-side validation** — every API route re-validates input with the shared Zod schema after
   authentication and authorization (`requirePermission` → `can(role, permission)`).
4. **Secrets never reach the browser** — server modules import `server-only`; `NEXT_PUBLIC_*` is the only
   client-visible configuration. Service-account credentials exist only in server env / Secret Manager.
5. **WhatsApp tokens** — the access token, app secret and webhook verify token are server secrets. The UI
   never has a token field; `/api/whatsapp/status` returns booleans and masked IDs only (unit tested).
   The webhook verifies `X-Hub-Signature-256` with a constant-time HMAC comparison.
6. **Honest UX** — success toasts appear only on `ok: true` API responses. Unauthorized operations show
   "Not saved".
7. **Logging** — structured JSON logs with request ids; keys matching token/secret/password/private key
   are redacted; internal error messages are never returned to clients.
8. **Customer privacy** — contact details readable by Admin and Staff only (rules + permission matrix);
   `maskPhone` is available for lower-privilege views.
9. **App Check** — initialized automatically when `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` is set; enforce in
   the Firebase console once clients are registered (Phase 2).
10. **HTTP headers** — `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, HSTS, `poweredByHeader: false`.

## Phase 1 status of each boundary

| Boundary                | State                                                                 |
| ----------------------- | --------------------------------------------------------------------- |
| Firestore rules         | Deny-by-default with role-aware reads; all client writes denied       |
| Storage rules           | Deny-by-default; admin-only reads of `branding/`                      |
| API auth guard          | Implemented (`lib/auth/server.ts`); no sign-in yet → 401              |
| WhatsApp webhook        | Signature + handshake verification implemented (functions)            |
| Content-Security-Policy | Not yet set (needs nonce support for the theme init script) — Phase 2 |
| Rate limiting           | Not yet — add at the edge / Cloud Armor with Phase 2 auth             |
