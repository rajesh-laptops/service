# Android application (future phase)

The native Android app will reuse the **same Firebase backend** as the web platform:

| Concern             | Shared contract                                                                                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication      | Firebase Auth (phone OTP / email). Role comes from the `role` custom claim (`admin`, `staff`, `dealer`, `customer`) and `linkedRecordId`.                                    |
| Data                | Cloud Firestore collections and document shapes in [`packages/shared-types`](../../packages/shared-types/src/index.ts) and [`docs/database`](../../docs/database/README.md). |
| Enumerations        | Status values, roles, locales in [`packages/constants`](../../packages/constants/src/index.ts) — values are persisted, never renamed.                                        |
| Business rules      | Status transitions and permissions in [`packages/business-rules`](../../packages/business-rules/src/index.ts) — the server re-validates every transition.                    |
| Security            | Firestore/Storage rules in [`firebase/`](../../firebase). Clients never write privileged data directly; they call HTTPS endpoints / Cloud Functions.                         |
| Localisation        | Keys and copy in `apps/web/src/lib/i18n/locales/{en,te,hi}/common.json` can be exported to Android `strings.xml`.                                                            |
| Timezone / currency | Asia/Kolkata, INR stored as integer paise.                                                                                                                                   |

Recommended stack: Kotlin, Jetpack Compose, Firebase Android BoM, App Check with Play Integrity.
Nothing in this folder is built in Phase 1.
