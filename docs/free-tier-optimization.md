# Free-tier optimization (local implementation)

Base: feat/platform-completion at e192ea289bb4408e14c240446d23d331975550e7.
Do not deploy this branch until the owner approves the preview and release.

## Scope
- Retire QR Studio, digital profile editor, promotional posts, Instagram management, offers, and the centralized content approval queues. Old portal URLs show a retired-feature message. Existing public links, historic records and read-only APIs remain; disabled write commands are rejected after authentication.
- The remaining blog, photo gallery and refurbished inventory retain draft editing and authorized publisher controls. Existing pending entries can be resolved from their respective modules. The separate dealer laptop approval process, repair estimate approvals and attendance requests are unchanged.
- New audio/video uploads are rejected in both the authenticated upload API and Storage rules. Repair jobs use written internal notes, dealer submissions retain the existing description and notes fields, and existing media references are not deleted. Photo uploads, attendance selfies and invoice downloads remain supported.
- Use responsive WebP for the homepage hero; do not load the original intro or autoplay hero videos.
- In-app notifications remain transactional with bell, unread counts and toast alerts. Do not register new push devices or send background FCM. Old token records can be unlinked on sign-out.
- Retain Firebase's existing 10:00, 11:00 and 22:15 IST attendance schedules as the only configured scheduler for these tasks. Remove Vercel duplicate cron registrations and automatic Google reviews sync; the existing authorized manual Sync Now remains. Keep rate-limit cleanup and aggregate reconciliation. Firebase retains the storage lifecycle maintenance schedule.

## Production release checklist (not executed)
1. Confirm the actual deployed commit/branch and snapshot Firestore + media, auth configuration, environment variables, current storage rules and scheduler inventory. Do not move or delete existing records.
2. Verify Firebase attendance schedules are deployed and successful at the exact existing IST times before removing Vercel duplicates. Confirm the 30-day selfie lifecycle rule before any schedule change.
3. Authorize and test a preview using separate test data; never expose production secrets in client code. Exercise public booking/tracking, all roles, invoice PDFs, photos, estimate approvals, attendance and dealer approval/financial workflows.
4. Deploy the matching Firebase Storage rules and Functions changes together with the web release only with owner approval. Explicitly retire the old deployed onInAppNotificationCreated trigger, after verifying no other notification service uses it. Verify all scheduled functions and old cron integrations in the actual account; editing source does not delete remote resources.
5. Check real Vercel invocation and CPU usage, Firestore reads/writes and Storage usage. No commercial Vercel Hobby hosting assumption: the subsequent Cloudflare Free migration needs a preview adapter/backend compatibility check and load tests.
6. Do not disable Firebase billing or remove storage/Cloud Functions until an approved, verified replacement preserves data and access. Firebase Blaze, R2, and other providers can incur charges. Domain renewal is separate. No guaranteed zero total bill yet.
7. No DNS switch until acceptance, with a rollback deployment and saved DNS records.

The current change does not migrate the database, change invoice generation, reduce essential collection query limits, introduce a Cloudflare backend adapter, deploy or change DNS. Those are separate compatibility/performance tasks.
