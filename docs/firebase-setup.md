# Firebase setup

Project used by the app: **rajesh-laptop-service** (web config is already in `apps/web/.env.local`, which is not committed).

## 1. Enable products (Firebase console)
1. **Authentication → Sign-in method:** enable **Email/Password** and **Phone**. Under Settings → Authorized domains, add your production domain.
2. **Firestore Database:** create the database in production mode, region `asia-south1` (Mumbai).
3. **Storage:** create the default bucket.
4. Optional: **App Check** with reCAPTCHA Enterprise. Put the site key in `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY`.

## 2. Server credentials (never commit)
Project settings → Service accounts → *Generate new private key*. Provide it to the Next.js server as **one** of these:
- `FIREBASE_SERVICE_ACCOUNT_JSON` (raw JSON or base64), or
- `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`, or
- Application Default Credentials when hosted on Google Cloud (App Hosting or Cloud Run).

Also set `FIREBASE_STORAGE_BUCKET=rajesh-laptop-service.firebasestorage.app`.

## 3. Deploy rules, indexes and functions
```bash
npm i -g firebase-tools && firebase login
firebase use --add rajesh-laptop-service
firebase deploy --only firestore:rules,firestore:indexes,storage
firebase deploy --only functions
```

## 4. Create the first admin
```bash
FIREBASE_SERVICE_ACCOUNT_JSON="$(cat service-account.json)" \
ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='choose-a-strong-one-123' ADMIN_NAME='Owner' \
pnpm bootstrap:admin
```
Sign in at `/login` → *Team & dealers*. Then complete **Settings → Business profile**. The website, invoices and messages show only what you enter there.

## Local development without cloud credentials
`pnpm dev:local` starts the Auth, Firestore and Storage emulators, creates `admin@local.test` with password `LocalAdmin2026`, and runs the app against them. Phone OTP codes appear in the emulator log.
