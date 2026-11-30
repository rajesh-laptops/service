# Firebase setup

Project used by the app: **rajesh-laptop-service**.

The public web config (API key, project ID, app ID and so on) is committed in `apps/web/src/config/firebase-web.ts`, so sign-in works on every machine and host without a `.env.local` file. These values are public by design. `NEXT_PUBLIC_FIREBASE_*` variables override them if set.

**Diagnostics:** `GET /api/health` reports `clientConfigured`, `clientMissing`, `adminConfigured` and `adminProblems`. It lists variable names and problems only, never values. The login page and the portal setup screen show the same problems.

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
Sign in at `/login`. Then complete **Settings → Business profile**. The website, invoices and messages show only what you enter there.

## Staff accounts
- **Admin → Staff → Register staff** (admins only): name, email, initial password. The server always assigns the Staff role; no role can be chosen.
- Or **Add staff**, which sends an invitation link; the staff member sets their own password.
- Passwords are reset from **Forgot password?** on the login page (a Firebase email).

## Customers
Customers have no accounts. They book online with their Gmail/email address, and they track and approve repairs on `/track` using the Service ID and **Continue with Google**. The server only shows a repair whose email matches the verified Google account. Enable the **Google** sign-in provider in Firebase Authentication (Phone sign-in is not used).

## Local development without cloud credentials
`pnpm dev:local` starts the Auth, Firestore and Storage emulators, creates `admin@local.test` with a randomly generated password (printed in the terminal; set `ADMIN_PASSWORD` to choose one), and runs the app against them. Phone OTP codes appear in the emulator log.
