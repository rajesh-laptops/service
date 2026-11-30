# Deployment

## Checks before deploying
```bash
pnpm install
pnpm typecheck && pnpm lint && pnpm test
pnpm test:integration      # Firestore/Auth/Storage emulators: lifecycle + security rules
pnpm test:e2e              # emulator-backed Playwright run
pnpm build
```

## Web app (Next.js)
Recommended: **Firebase App Hosting** (or Cloud Run) in `asia-south1`, which provides Application Default Credentials.
1. Connect the GitHub repository and set the root directory to `apps/web`.
2. Environment: all `NEXT_PUBLIC_FIREBASE_*` values (public), `NEXT_PUBLIC_APP_ENV=production`, `NEXT_PUBLIC_APP_URL`, `FIREBASE_STORAGE_BUCKET`, and the `META_WHATSAPP_*` values as **secrets**.
3. Add the domain under Firebase Authentication → Authorized domains.

Any Node 22 host works (`pnpm build && pnpm start`) as long as the server environment holds the Admin credentials described in `firebase-setup.md`.

## Firebase
```bash
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```
Functions deployed: `whatsappWebhook`, `onNotificationJobCreated`, `sweepNotifications` (every 5 minutes), `approvalReminders` (daily 11:00 IST), `rebuildAggregates` (02:30 IST), `health`.

## After the first deploy
1. Run `pnpm bootstrap:admin` once.
2. Fill in Settings: business profile, hours, slots, GST, numbering and warranty.
3. Invite staff (Users / Staff) and dealers (Dealers).
4. Complete `whatsapp-setup.md`.
