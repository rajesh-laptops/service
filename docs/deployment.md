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
2. Environment: all `NEXT_PUBLIC_FIREBASE_*` values (public), `NEXT_PUBLIC_APP_ENV=production`, `NEXT_PUBLIC_APP_URL`, `FIREBASE_STORAGE_BUCKET`. WhatsApp needs no configuration (Click-to-Chat).
3. Add the domain under Firebase Authentication → Authorized domains.

### Vercel
- **Root Directory:** `apps/web`, with "Include source files outside of the Root Directory" left **enabled** (the shared `packages/*` live outside it).
- **Install / build:** taken from `apps/web/vercel.json` (`pnpm install --frozen-lockfile`, `pnpm run build`). pnpm finds `pnpm-workspace.yaml` at the repo root and links every `@lsc/*` package locally (`workspace:*`); they are private and are never fetched from or published to npm.
- **pnpm version:** 10.x (from `packageManager` in the root `package.json`). Do not set any Install Command override in the Vercel dashboard.
- **Cron jobs:** defined in `apps/web/vercel.json` (Vercel only reads `vercel.json` from the Root Directory). Set `CRON_SECRET` in the project's environment variables.

Any Node 22 host works (`pnpm build && pnpm start`) as long as the server environment holds the Admin credentials described in `firebase-setup.md`.

## Firebase
```bash
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```
Functions: `onInAppNotificationCreated` (web push), `attendanceReminder` (10:00 IST), `attendanceAutoCheckIn` (11:00 IST), `rebuildAggregates` (02:30 IST), `syncReviews`, `storageMaintenance`, `health`. When you deploy, the Firebase CLI offers to delete the removed WhatsApp functions (`whatsappWebhook`, `onNotificationJobCreated`, `sweepNotifications`, `approvalReminders`) — answer yes.

## After the first deploy
1. Run `pnpm bootstrap:admin` once.
2. Fill in Settings: business profile, hours, slots, GST, numbering and warranty.
3. Invite staff (Users / Staff) and dealers (Dealers).
4. WhatsApp: nothing to set up — see `whatsapp-click-to-chat.md`.
