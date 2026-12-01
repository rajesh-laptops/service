import { sanitizePermissions } from "@lsc/business-rules";
import { COLLECTIONS, DEFAULT_DEALER_PERMISSIONS, DEFAULT_STAFF_PERMISSIONS, PERMISSIONS, type AccountStatus, type Locale, type Permission, type UserRole } from "@lsc/constants";
import type { UserDoc } from "@lsc/shared-types";
import {
  changeUserRoleSchema,
  completeInvitationSchema,
  createManagedUserSchema,
  deleteManagedUserSchema,
  registerStaffSchema,
  resetUserAccessSchema,
  updateManagedUserSchema,
  updateMyProfileSchema,
  updatePermissionsSchema,
  userStatusSchema,
  uidSchema,
  type z,
} from "@lsc/validation";
import type { DecodedIdToken } from "firebase-admin/auth";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { writeAudit, writeAuditNow, writeSecurityEvent } from "../audit";
import { actorOf, type Caller, type CommandContext } from "../context";
import { randomToken, sha256 } from "../crypto";
import { AppError, notFound } from "../errors";
import { adminAuth, db } from "../firebase";
import { enforceRateLimit } from "../ratelimit";
import { settingsRef } from "../settings";

const users = () => db().collection(COLLECTIONS.users);
const INVITE_TTL_HOURS = 72;

/* --------------------------------- claims ---------------------------------- */

export interface RoleClaims {
  role: UserRole;
  st: AccountStatus;
  perms?: Permission[];
  cid?: string;
  did?: string;
}

/** Custom claims drive security rules. Kept small (Firebase limits claims to 1000 bytes). */
export async function syncClaims(uid: string, user: Pick<UserDoc, "role" | "status" | "permissions" | "customerId" | "dealerId">): Promise<void> {
  const claims: RoleClaims = { role: user.role, st: user.status };
  if (user.role === "staff") claims.perms = user.permissions;
  if (user.customerId) claims.cid = user.customerId;
  if (user.dealerId) claims.did = user.dealerId;
  await adminAuth().setCustomUserClaims(uid, claims as unknown as Record<string, unknown>);
}

/* --------------------------------- caller ---------------------------------- */

export function callerFromUserDoc(d: UserDoc): Caller {
  const effectiveStatus: AccountStatus = d.deletedAt ? "deactivated" : d.status;
  const dealerPermissions =
    d.role === "dealer"
      ? Array.isArray(d.dealerPermissions)
        ? d.dealerPermissions
        : [...DEFAULT_DEALER_PERMISSIONS]
      : [];
  return {
    uid: d.uid,
    role: d.role,
    status: effectiveStatus,
    permissions: d.role === "staff" ? sanitizePermissions(d.permissions ?? []) : [],
    dealerPermissions,
    displayName: d.displayName,
    email: d.email,
    phone: d.phone,
    customerId: d.customerId ?? null,
    dealerId: d.dealerId ?? null,
    preferredLocale: d.preferredLocale ?? "en",
  };
}

/** Verify a Firebase ID token (revocation-checked) and load the caller's profile. */
export async function verifyIdTokenStrict(idToken: string): Promise<DecodedIdToken> {
  try {
    return await adminAuth().verifyIdToken(idToken, true);
  } catch (cause) {
    throw new AppError("UNAUTHENTICATED", "Your session has expired. Please sign in again.", { cause });
  }
}

export async function loadCaller(uid: string): Promise<Caller | null> {
  const snap = await users().doc(uid).get();
  return snap.exists ? callerFromUserDoc(snap.data() as UserDoc) : null;
}

/* --------------------------- current user profile -------------------------- */

/**
 * Called after every sign-in. Only admin, staff, and dealer accounts exist — customers track
 * repairs via their unique Repair ID and never hold a user profile.
 */
export async function getCurrentUserProfile(token: DecodedIdToken): Promise<{ user: UserDoc; claimsUpdated: boolean }> {
  const ref = users().doc(token.uid);
  const snap = await ref.get();
  if (snap.exists) {
    const user = snap.data() as UserDoc;
    await ref.update({ lastLoginAt: FieldValue.serverTimestamp() });
    const claimsStale = token.role !== user.role || token.st !== user.status || (user.customerId ?? undefined) !== token.cid || (user.dealerId ?? undefined) !== token.did;
    if (claimsStale) await syncClaims(token.uid, user);
    return { user, claimsUpdated: claimsStale };
  }

  await writeSecurityEvent("profile_missing", { uid: token.uid, provider: token.firebase?.sign_in_provider ?? null });
  throw new AppError("FORBIDDEN", "This account is not registered. Contact the service center.");
}

export function newCustomerProfile(id: string, code: string, c: { name: string; phone: string; email: string | null; locale: Locale; consent: boolean; source: string }, uid: string | null = null) {
  const now = FieldValue.serverTimestamp();
  return {
    id,
    code,
    name: c.name,
    phone: c.phone,
    email: c.email,
    uid,
    preferredLocale: c.locale,
    whatsapp: { consent: c.consent ? "granted" : "unknown", optedOut: false, source: c.consent ? c.source : null, updatedAt: c.consent ? now : null },
    stats: { bookings: 0, services: 0, totalPaidPaise: 0 },
    notes: null,
    createdAt: now,
    updatedAt: now,
  };
}

/* ------------------------------ first admin -------------------------------- */

function mapBootstrapError(cause: unknown): AppError {
  if (cause instanceof AppError) return cause;
  const err = cause as { code?: string; message?: string; errorInfo?: { code?: string; message?: string } };
  const code = err?.code || err?.errorInfo?.code || "";
  const msg = err?.message || err?.errorInfo?.message || "";
  if (code === "auth/configuration-not-found" || /CONFIGURATION_NOT_FOUND/i.test(msg)) {
    return new AppError(
      "NOT_CONFIGURED",
      "Firebase Authentication is not enabled yet for project rajesh-laptop-service. Open Firebase Console → Build → Authentication → Get Started, enable Email/Password sign-in, and retry.",
      { cause, expose: true },
    );
  }
  if (code === "auth/operation-not-allowed" || /OPERATION_NOT_ALLOWED/i.test(msg)) {
    return new AppError(
      "NOT_CONFIGURED",
      "Email/Password sign-in is disabled in Firebase Console. Enable Authentication → Sign-in method → Email/Password and retry.",
      { cause, expose: true },
    );
  }
  if (code === "auth/invalid-password" || code === "auth/weak-password") {
    return new AppError("VALIDATION_FAILED", "Password must be at least 10 characters and include both letters and numbers.", {
      cause,
      fieldErrors: { password: ["validation.passwordWeak"] },
    });
  }
  if (code === "auth/invalid-email") {
    return new AppError("VALIDATION_FAILED", "Please enter a valid administrator email address.", {
      cause,
      fieldErrors: { email: ["validation.invalidEmail"] },
    });
  }
  if (code === "auth/insufficient-permission" || /PERMISSION_DENIED/i.test(msg)) {
    return new AppError(
      "NOT_CONFIGURED",
      "The Firebase service account lacks permission for Authentication or Firestore. Grant it the Firebase Admin SDK Administrator Service Agent role in IAM and retry.",
      { cause, expose: true },
    );
  }
  return new AppError(
    "BUSINESS_RULE",
    `Admin setup failed${code ? ` (${code})` : ""}: ${msg ? msg.slice(0, 180) : "Please check Firebase Authentication & Firestore settings and retry."}`,
    { cause, expose: true },
  );
}

/**
 * One-time CLI bootstrap of the first Admin.
 * - Atomically acquires `system/bootstrapLock` and verifies no admin exists.
 * - NEVER overwrites an existing Firebase Authentication account's password.
 * - Locks itself permanently after first admin creation so bootstrap cannot be reused.
 */
export async function bootstrapFirstAdmin(input: { email: string; password: string; displayName: string; phone?: string; preferredLocale?: Locale }): Promise<{ uid: string }> {
  const email = input.email.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError("VALIDATION_FAILED", "A valid email address is required.");
  if (input.password.length < 10) throw new AppError("VALIDATION_FAILED", "Password must be at least 10 characters.");

  const lockRef = db().collection("system").doc("bootstrapLock");

  await db().runTransaction(async (tx) => {
    const [existingAdmins, lockSnap] = await Promise.all([
      tx.get(users().where("role", "==", "admin").limit(1)),
      tx.get(lockRef),
    ]);
    if (!existingAdmins.empty) {
      throw new AppError("CONFLICT", "An admin already exists. Initial bootstrap cannot be reused; use the Admin portal to create more users.");
    }
    if (lockSnap.exists) {
      const completedAt = lockSnap.get("completedAt");
      const startedAt = lockSnap.get("startedAt") as { toMillis?: () => number } | undefined;
      const stale = !completedAt && (!startedAt?.toMillis || Date.now() - startedAt.toMillis() > 60_000);
      if (!stale) {
        throw new AppError("CONFLICT", "Initial admin bootstrap is already completed or in progress.");
      }
      tx.set(lockRef, { startedAt: FieldValue.serverTimestamp(), via: "cli" });
      return;
    }
    tx.create(lockRef, { startedAt: FieldValue.serverTimestamp(), via: "cli" });
  });

  let record;
  try {
    record = await adminAuth().createUser({ email, password: input.password, displayName: input.displayName, emailVerified: true });
  } catch (cause) {
    // Release the incomplete lock if no admin was created.
    await lockRef.delete().catch(() => undefined);
    const code = (cause as { code?: string }).code;
    if (code === "auth/email-already-exists") {
      throw new AppError(
        "CONFLICT",
        `A Firebase Authentication user already exists for ${email}. Bootstrap will not overwrite an existing account's password. Manual recovery: either re-run bootstrap with a fresh unused email, or remove/recover the conflicting account in Firebase Console → Authentication before retrying.`,
      );
    }
    throw mapBootstrapError(cause);
  }

  const user = {
    uid: record.uid,
    role: "admin" as const,
    status: "active" as const,
    displayName: input.displayName,
    email,
    phone: input.phone ?? null,
    permissions: [...PERMISSIONS],
    preferredLocale: input.preferredLocale ?? ("en" as const),
    customerId: null,
    dealerId: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  try {
    await users().doc(record.uid).set(user);
    await syncClaims(record.uid, { ...user, permissions: [] });
    await lockRef.set({ completedAt: FieldValue.serverTimestamp(), adminUid: record.uid, via: "cli" }, { merge: true });
    await writeAuditNow({ action: "user.bootstrap_admin", actor: { uid: "system", name: "Bootstrap CLI", role: "system" }, targetType: "user", targetId: record.uid, summary: `First admin ${email} created via CLI bootstrap` });
  } catch (cause) {
    const check = await users().where("role", "==", "admin").limit(1).get().catch(() => null);
    if (check && check.empty) await lockRef.delete().catch(() => undefined);
    throw mapBootstrapError(cause);
  }
  return { uid: record.uid };
}



function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new AppError("INTERNAL", message, { expose: true })), ms);
    }),
  ]);
}

/** Non-destructive live readiness check for Firestore and Firebase Auth (used by /api/health?probe=1). */
export async function probeFirebaseAdmin(timeoutMs = 4500): Promise<{
  firestoreOk: boolean;
  firestoreError: string | null;
  authOk: boolean;
  authError: string | null;
}> {
  const [fsRes, authRes] = await Promise.allSettled([
    withTimeout(db().collection("system").doc("bootstrapLock").get(), timeoutMs, "Firestore timed out."),
    withTimeout(adminAuth().listUsers(1), timeoutMs, "Firebase Auth timed out."),
  ]);
  const fsErr = fsRes.status === "rejected" ? mapBootstrapError(fsRes.reason).message : null;
  const authErr = authRes.status === "rejected" ? mapBootstrapError(authRes.reason).message : null;
  return {
    firestoreOk: fsRes.status === "fulfilled",
    firestoreError: fsErr,
    authOk: authRes.status === "fulfilled",
    authError: authErr,
  };
}

/** Read-only initialization check (never creates accounts or exposes user emails/counts). */
export async function getBootstrapStatus(timeoutArg?: unknown): Promise<{ hasAdmin: boolean; onboardingCompleted: boolean }> {
  const timeoutMs = typeof timeoutArg === "number" && Number.isFinite(timeoutArg) && timeoutArg > 0 ? timeoutArg : 5000;

  const [lockSnap, adminSnap, settingsSnap] = await withTimeout(
    Promise.all([
      db().collection("system").doc("bootstrapLock").get(),
      users().where("role", "==", "admin").select().limit(1).get(),
      settingsRef().get(),
    ]),
    timeoutMs,
    "Database connection timed out while checking initialization status. Please retry.",
  );

  const hasAdmin = !adminSnap.empty || Boolean(lockSnap.exists && lockSnap.get("completedAt"));
  const onboardingCompleted = Boolean(settingsSnap.exists && (settingsSnap.get("onboardingCompleted") || settingsSnap.get("profile.businessName")));
  return { hasAdmin, onboardingCompleted };
}

/* --------------------------- managed user accounts ------------------------- */

async function createInvitation(
  uid: string,
  email: string,
  role: UserRole,
  createdBy: string,
  meta?: { displayName?: string; phone?: string | null; designation?: UserDoc["designation"]; permissions?: Permission[]; createdByName?: string },
) {
  const token = randomToken(32);
  const tokenHash = sha256(token);
  const normalizedEmail = email.trim().toLowerCase();

  // Revoke any prior pending legacy invitations for the same pre-created user.
  const prior = await db().collection(COLLECTIONS.invitations).where("uid", "==", uid).where("used", "==", false).limit(10).get();
  const batch = db().batch();
  for (const doc of prior.docs) {
    if (!doc.get("revokedAt")) {
      batch.update(doc.ref, {
        status: "revoked",
        revokedAt: FieldValue.serverTimestamp(),
        revokedBy: createdBy,
        revokedByName: meta?.createdByName ?? "Admin",
        revokeReason: "Superseded by re-issued invitation",
      });
    }
  }
  batch.set(db().collection(COLLECTIONS.invitations).doc(tokenHash), {
    id: tokenHash,
    tokenHash,
    uid,
    email: normalizedEmail,
    role,
    status: "pending",
    displayName: meta?.displayName ?? normalizedEmail,
    phone: meta?.phone ?? null,
    designation: role === "staff" ? (meta?.designation ?? "technician") : null,
    permissions: role === "staff" ? (meta?.permissions ?? []) : [],
    dealerConfig: null,
    notes: null,
    isLegacyPrecreated: true,
    createdBy,
    createdByName: meta?.createdByName ?? "Admin",
    used: false,
    usedAt: null,
    acceptedAt: null,
    acceptedByUid: null,
    acceptedByEmail: null,
    acceptedByName: null,
    revokedAt: null,
    revokedBy: null,
    revokedByName: null,
    revokeReason: null,
    regeneratedFromId: null,
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_TTL_HOURS * 3600_000),
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  // Only the hash is stored; the raw token exists only in the link returned once to the Admin.
  return { invitePath: `/invite/${token}`, expiresInHours: INVITE_TTL_HOURS };
}

export async function createManagedUser(ctx: CommandContext, input: z.output<typeof createManagedUserSchema>) {
  const email = input.email.trim().toLowerCase();
  let record;
  try {
    record = await adminAuth().createUser({ email, displayName: input.displayName, password: randomToken(24), disabled: false });
  } catch (cause) {
    if ((cause as { code?: string }).code === "auth/email-already-exists") throw new AppError("CONFLICT", "An account with this email already exists.");
    throw cause;
  }
  const permissions = input.role === "admin" ? [...PERMISSIONS] : sanitizePermissions(input.permissions ?? DEFAULT_STAFF_PERMISSIONS);
  const user = {
    uid: record.uid,
    role: input.role,
    status: "invited" as AccountStatus,
    displayName: input.displayName,
    email,
    phone: input.phone,
    permissions,
    preferredLocale: "en" as Locale,
    designation: input.role === "staff" ? input.designation : null,
    customerId: null,
    dealerId: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    createdBy: ctx.caller!.uid,
  };
  await db().runTransaction(async (tx) => {
    tx.create(users().doc(record.uid), user);
    if (input.role === "staff") {
      tx.create(db().collection(COLLECTIONS.staffProfiles).doc(record.uid), {
        id: record.uid,
        name: input.displayName,
        email,
        phone: input.phone,
        designation: input.designation,
        status: "invited",
        activeJobs: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    writeAudit(tx, { action: "user.create", actor: actorOf(ctx), targetType: "user", targetId: record.uid, summary: `${input.role} ${email} invited`, after: { role: input.role, permissions }, requestId: ctx.requestId });
  });
  await syncClaims(record.uid, user);
  const invite = await createInvitation(record.uid, email, input.role, ctx.caller!.uid, {
    displayName: input.displayName,
    phone: input.phone,
    designation: input.role === "staff" ? input.designation : null,
    permissions,
    createdByName: ctx.caller!.displayName,
  });
  return { uid: record.uid, ...invite };
}

/**
 * Admin registers a staff member with an initial password (no invitation round-trip).
 * The role is fixed to "staff" here — it is never taken from client input.
 */
export async function registerStaffAccount(ctx: CommandContext, input: z.output<typeof registerStaffSchema>) {
  if (ctx.caller?.role !== "admin") throw new AppError("FORBIDDEN", "Only administrators can register staff.");
  const email = input.email.toLowerCase();
  let record;
  try {
    record = await adminAuth().createUser({ email, displayName: input.displayName, password: input.password, emailVerified: false, disabled: false });
  } catch (cause) {
    const code = (cause as { code?: string }).code;
    if (code === "auth/email-already-exists") throw new AppError("CONFLICT", "An account with this email already exists.");
    if (code === "auth/invalid-password") throw new AppError("VALIDATION_FAILED", "Password does not meet the requirements.", { fieldErrors: { password: ["validation.passwordWeak"] } });
    throw cause;
  }
  const permissions = sanitizePermissions(DEFAULT_STAFF_PERMISSIONS);
  const user = {
    uid: record.uid,
    role: "staff" as const,
    status: "active" as AccountStatus,
    displayName: input.displayName,
    email,
    phone: input.phone ?? null,
    permissions,
    preferredLocale: "en" as Locale,
    designation: input.designation,
    customerId: null,
    dealerId: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    createdBy: ctx.caller.uid,
  };
  try {
    await db().runTransaction(async (tx) => {
      tx.create(users().doc(record.uid), user);
      tx.create(db().collection(COLLECTIONS.staffProfiles).doc(record.uid), {
        id: record.uid,
        name: input.displayName,
        email,
        phone: input.phone ?? null,
        designation: input.designation,
        status: "active",
        activeJobs: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      writeAudit(tx, { action: "user.register_staff", actor: actorOf(ctx), targetType: "user", targetId: record.uid, summary: `Staff ${email} registered by admin`, after: { role: "staff", permissions }, requestId: ctx.requestId });
    });
  } catch (error) {
    // Never leave an Auth account without its profile.
    await adminAuth().deleteUser(record.uid).catch(() => undefined);
    throw error;
  }
  await syncClaims(record.uid, user);
  return { uid: record.uid, email };
}

export async function resendInvitation(ctx: CommandContext, input: z.output<typeof uidSchema>) {
  const snap = await users().doc(input.uid).get();
  if (!snap.exists) throw notFound("User");
  const user = snap.data() as UserDoc;
  if (user.status !== "invited") throw new AppError("BUSINESS_RULE", "This user has already accepted the invitation.");
  const invite = await createInvitation(user.uid, user.email ?? "", user.role, ctx.caller!.uid, {
    displayName: user.displayName,
    phone: user.phone,
    designation: user.designation ?? null,
    permissions: user.permissions ?? [],
    createdByName: ctx.caller!.displayName,
  });
  await writeAuditNow({ action: "user.invitation_resent", actor: actorOf(ctx), targetType: "user", targetId: user.uid, summary: `Invitation re-issued to ${user.email}`, requestId: ctx.requestId });
  return invite;
}

export async function completeInvitation(ctx: CommandContext, input: z.output<typeof completeInvitationSchema>) {
  await enforceRateLimit("invite-complete", ctx.ip ?? "anon", 20, 900);
  const ref = db().collection(COLLECTIONS.invitations).doc(sha256(input.token));
  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError("NOT_FOUND", "This invitation link is invalid.");
    const inv = snap.data()!;
    if (inv.isLegacyPrecreated === false || !inv.uid) {
      throw new AppError(
        "BUSINESS_RULE",
        "This invitation requires signing in and verifying your email address before acceptance.",
        { rule: "EMAIL_VERIFICATION_REQUIRED" },
      );
    }
    if (inv.revokedAt || inv.status === "revoked") {
      throw new AppError("BUSINESS_RULE", "This invitation has been revoked by an administrator.", { rule: "INVITE_REVOKED" });
    }
    if (inv.used || inv.status === "accepted") throw new AppError("CONFLICT", "This invitation has already been used.");
    if ((inv.expiresAt as Timestamp).toMillis() < Date.now()) throw new AppError("BUSINESS_RULE", "This invitation has expired. Ask the admin to resend it.", { rule: "INVITE_EXPIRED" });
    const userRef = users().doc(inv.uid as string);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists || (userSnap.get("status") as AccountStatus) !== "invited" || userSnap.get("deletedAt")) {
      throw new AppError("CONFLICT", "This account is not awaiting activation.");
    }
    const displayName = (userSnap.get("displayName") as string) ?? (inv.email as string);
    tx.update(ref, {
      status: "accepted",
      used: true,
      usedAt: FieldValue.serverTimestamp(),
      acceptedAt: FieldValue.serverTimestamp(),
      acceptedByUid: inv.uid as string,
      acceptedByEmail: String(inv.email ?? "").toLowerCase(),
      acceptedByName: displayName,
    });
    tx.update(userRef, { status: "active", updatedAt: FieldValue.serverTimestamp() });
    if (userSnap.get("role") === "staff") tx.update(db().collection(COLLECTIONS.staffProfiles).doc(inv.uid as string), { status: "active" });
    if (userSnap.get("dealerId")) tx.update(db().collection(COLLECTIONS.dealerProfiles).doc(userSnap.get("dealerId") as string), { status: "active" });
    writeAudit(tx, { action: "user.invitation_completed", actor: { uid: inv.uid as string, name: displayName, role: inv.role as UserRole }, targetType: "user", targetId: inv.uid as string, summary: "Invitation accepted", requestId: ctx.requestId });
    return { uid: inv.uid as string, email: inv.email as string, user: { ...(userSnap.data() as UserDoc), status: "active" as const } };
  });
  await adminAuth().updateUser(result.uid, { password: input.password, emailVerified: true });
  await adminAuth().revokeRefreshTokens(result.uid);
  await syncClaims(result.uid, result.user);
  return { email: result.email };
}

export async function updateManagedUser(ctx: CommandContext, input: z.output<typeof updateManagedUserSchema>) {
  const ref = users().doc(input.uid);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("User");
    const before = snap.data() as UserDoc;
    if (before.deletedAt) throw new AppError("BUSINESS_RULE", "Deleted accounts cannot be modified.", { rule: "USER_DELETED" });
    if (before.role === "customer") throw new AppError("FORBIDDEN", "Customer profiles are managed from Customers.");
    if (ctx.caller!.role !== "admin" && before.role !== "staff") {
      throw new AppError("FORBIDDEN", "Only administrators can modify administrator or dealer accounts.");
    }
    const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp(), updatedBy: ctx.caller!.uid };
    if (input.displayName) patch.displayName = input.displayName;
    if (input.phone) patch.phone = input.phone;
    if (input.designation && before.role === "staff") patch.designation = input.designation;
    tx.update(ref, patch);
    if (before.role === "staff") {
      tx.set(db().collection(COLLECTIONS.staffProfiles).doc(input.uid), { ...(input.displayName ? { name: input.displayName } : {}), ...(input.phone ? { phone: input.phone } : {}), ...(input.designation ? { designation: input.designation } : {}), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
    writeAudit(tx, { action: "user.update", actor: actorOf(ctx), targetType: "user", targetId: input.uid, summary: "Profile updated", before: { displayName: before.displayName, phone: before.phone }, after: patch, requestId: ctx.requestId });
  });
  if (input.displayName) await adminAuth().updateUser(input.uid, { displayName: input.displayName });
  return { uid: input.uid };
}

/** Activate, suspend or deactivate. History is never deleted; access is cut immediately. */
export async function setUserStatus(ctx: CommandContext, input: z.output<typeof userStatusSchema>) {
  if (input.uid === ctx.caller!.uid) throw new AppError("FORBIDDEN", "You cannot change your own account status.");
  const ref = users().doc(input.uid);
  const user = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("User");
    const before = snap.data() as UserDoc;
    if (before.deletedAt) throw new AppError("BUSINESS_RULE", "Deleted accounts cannot be reactivated. Create a new account instead.", { rule: "USER_DELETED" });
    if (before.role === "admin" && input.status !== "active") {
      const admins = await tx.get(users().where("role", "==", "admin").where("status", "==", "active").limit(2));
      if (admins.size < 2) throw new AppError("BUSINESS_RULE", "At least one active admin must remain.", { rule: "LAST_ADMIN" });
    }
    tx.update(ref, { status: input.status, updatedAt: FieldValue.serverTimestamp(), updatedBy: ctx.caller!.uid });
    if (before.role === "staff") tx.update(db().collection(COLLECTIONS.staffProfiles).doc(input.uid), { status: input.status, updatedAt: FieldValue.serverTimestamp() });
    if (before.dealerId) tx.update(db().collection(COLLECTIONS.dealerProfiles).doc(before.dealerId), { status: input.status, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: "user.status", actor: actorOf(ctx), targetType: "user", targetId: input.uid, summary: `${before.status} → ${input.status}`, before: { status: before.status }, after: { status: input.status }, reason: input.reason, requestId: ctx.requestId });
    return { ...before, status: input.status };
  });
  await adminAuth().updateUser(input.uid, { disabled: input.status === "deactivated" });
  await syncClaims(input.uid, user);
  if (input.status !== "active") await adminAuth().revokeRefreshTokens(input.uid);
  return { uid: input.uid, status: input.status };
}

export async function revokeUserSessions(ctx: CommandContext, input: z.output<typeof uidSchema>) {
  const snap = await users().doc(input.uid).get();
  if (!snap.exists) throw notFound("User");
  const user = snap.data() as UserDoc;
  if (user.deletedAt) throw new AppError("BUSINESS_RULE", "This account has been permanently deleted.", { rule: "USER_DELETED" });
  await adminAuth().revokeRefreshTokens(input.uid);
  await writeAuditNow({ action: "user.sessions_revoked", actor: actorOf(ctx), targetType: "user", targetId: input.uid, summary: "All sessions revoked", requestId: ctx.requestId });
  return { uid: input.uid };
}

export async function updateUserPermissions(ctx: CommandContext, input: z.output<typeof updatePermissionsSchema>) {
  if (input.uid === ctx.caller!.uid) throw new AppError("FORBIDDEN", "You cannot change your own permissions.");
  const ref = users().doc(input.uid);
  const permissions = sanitizePermissions(input.permissions);
  const user = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("User");
    const before = snap.data() as UserDoc;
    if (before.deletedAt) throw new AppError("BUSINESS_RULE", "Deleted accounts cannot be modified.", { rule: "USER_DELETED" });
    if (before.role !== "staff") throw new AppError("BUSINESS_RULE", "Permissions can only be assigned to staff accounts.", { rule: "NOT_STAFF" });
    tx.update(ref, { permissions, updatedAt: FieldValue.serverTimestamp(), updatedBy: ctx.caller!.uid });
    writeAudit(tx, { action: "user.permissions", actor: actorOf(ctx), targetType: "user", targetId: input.uid, summary: "Permissions changed", before: { permissions: before.permissions }, after: { permissions }, requestId: ctx.requestId });
    return { ...before, permissions };
  });
  await syncClaims(input.uid, user);
  // Force token refresh so rules see the new permissions immediately.
  await adminAuth().revokeRefreshTokens(input.uid);
  return { uid: input.uid, permissions };
}

/**
 * Admin changes a managed user's permitted role (`staff`, `dealer`, or `admin`).
 * Protects against self-demotion and removing the last active admin.
 */
export async function changeUserRole(ctx: CommandContext, input: z.output<typeof changeUserRoleSchema>) {
  if (input.uid === ctx.caller!.uid) throw new AppError("FORBIDDEN", "You cannot change your own role.");
  const ref = users().doc(input.uid);
  const updated = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("User");
    const before = snap.data() as UserDoc;
    if (before.deletedAt) throw new AppError("BUSINESS_RULE", "Deleted accounts cannot have their role changed.", { rule: "USER_DELETED" });
    if (before.role === "customer") throw new AppError("FORBIDDEN", "Customer records cannot be promoted to portal roles.");
    if (before.role === "admin" && input.role !== "admin") {
      const admins = await tx.get(users().where("role", "==", "admin").where("status", "==", "active").limit(2));
      if (admins.size < 2) throw new AppError("BUSINESS_RULE", "At least one active admin must remain.", { rule: "LAST_ADMIN" });
    }
    if (input.role === "dealer" && !before.dealerId) {
      throw new AppError("BUSINESS_RULE", "Dealer accounts must be linked to a dealer profile. Create dealer logins from Dealers.", { rule: "DEALER_PROFILE_REQUIRED" });
    }
    const permissions = input.role === "admin" ? [...PERMISSIONS] : input.role === "staff" ? sanitizePermissions(before.permissions?.length ? before.permissions : DEFAULT_STAFF_PERMISSIONS) : [];
    const designation = input.role === "staff" ? input.designation ?? before.designation ?? "technician" : null;
    tx.update(ref, {
      role: input.role,
      permissions,
      designation,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: ctx.caller!.uid,
    });
    if (input.role === "staff") {
      tx.set(
        db().collection(COLLECTIONS.staffProfiles).doc(input.uid),
        {
          id: input.uid,
          name: before.displayName,
          email: before.email ?? "",
          phone: before.phone ?? "",
          designation: designation ?? "technician",
          status: before.status,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    } else if (before.role === "staff") {
      tx.set(db().collection(COLLECTIONS.staffProfiles).doc(input.uid), { status: "deactivated", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
    writeAudit(tx, {
      action: "user.role_change",
      actor: actorOf(ctx),
      targetType: "user",
      targetId: input.uid,
      summary: `Role ${before.role} → ${input.role}`,
      before: { role: before.role, permissions: before.permissions },
      after: { role: input.role, permissions },
      reason: input.reason,
      requestId: ctx.requestId,
    });
    return { ...before, role: input.role, permissions, designation };
  });
  await syncClaims(input.uid, updated);
  await adminAuth().revokeRefreshTokens(input.uid);
  return { uid: input.uid, role: input.role };
}

/**
 * Admin deletes a managed user's authentication access while preserving historical business
 * records, service jobs, invoices, dealer ledgers, and audit logs.
 */
export async function deleteManagedUser(ctx: CommandContext, input: z.output<typeof deleteManagedUserSchema>) {
  if (input.uid === ctx.caller!.uid) throw new AppError("FORBIDDEN", "You cannot delete your own account.");
  const ref = users().doc(input.uid);
  const removed = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("User");
    const before = snap.data() as UserDoc;
    if (before.deletedAt) throw new AppError("BUSINESS_RULE", "This account has already been deleted.", { rule: "USER_DELETED" });
    if (before.role === "customer") throw new AppError("FORBIDDEN", "Customer records are managed from Customers.");
    if (before.role === "admin" && before.status === "active") {
      const admins = await tx.get(users().where("role", "==", "admin").where("status", "==", "active").limit(2));
      if (admins.size < 2) throw new AppError("BUSINESS_RULE", "At least one active admin must remain.", { rule: "LAST_ADMIN" });
    }
    tx.update(ref, {
      status: "deactivated",
      permissions: [],
      deletedAt: FieldValue.serverTimestamp(),
      deletedBy: ctx.caller!.uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: ctx.caller!.uid,
    });
    if (before.role === "staff") {
      tx.set(db().collection(COLLECTIONS.staffProfiles).doc(input.uid), { status: "deactivated", deletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
    if (before.dealerId) {
      tx.set(db().collection(COLLECTIONS.dealerProfiles).doc(before.dealerId), { status: "deactivated", uid: null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
    writeAudit(tx, {
      action: "user.delete",
      actor: actorOf(ctx),
      targetType: "user",
      targetId: input.uid,
      summary: `Removed ${before.role} access for ${before.email ?? before.displayName} (business history preserved)`,
      before: { role: before.role, status: before.status, email: before.email },
      after: { status: "deactivated", deleted: true },
      reason: input.reason,
      requestId: ctx.requestId,
    });
    return before;
  });
  await adminAuth().revokeRefreshTokens(input.uid).catch(() => undefined);
  await adminAuth()
    .deleteUser(input.uid)
    .catch((err: { code?: string }) => {
      if (err?.code !== "auth/user-not-found") throw err;
    });
  return { uid: input.uid, email: removed.email, deleted: true };
}

/**
 * Admin resets a user's access: revokes active sessions and issues either a fresh activation invite
 * (if still invited) or a one-time Firebase password reset link for active/suspended accounts.
 */
export async function resetUserAccess(ctx: CommandContext, input: z.output<typeof resetUserAccessSchema>) {
  const snap = await users().doc(input.uid).get();
  if (!snap.exists) throw notFound("User");
  const user = snap.data() as UserDoc;
  if (user.deletedAt) throw new AppError("BUSINESS_RULE", "Deleted accounts cannot be reset.", { rule: "USER_DELETED" });
  if (!user.email) throw new AppError("BUSINESS_RULE", "This account does not have an email address.");
  if (user.status === "deactivated") throw new AppError("BUSINESS_RULE", "Reactivate this account before resetting access.");
  await adminAuth().revokeRefreshTokens(input.uid).catch(() => undefined);
  if (user.status === "invited") {
    const invite = await createInvitation(user.uid, user.email, user.role, ctx.caller!.uid, {
      displayName: user.displayName,
      phone: user.phone,
      designation: user.designation ?? null,
      permissions: user.permissions ?? [],
      createdByName: ctx.caller!.displayName,
    });
    await writeAuditNow({
      action: "user.reset_access",
      actor: actorOf(ctx),
      targetType: "user",
      targetId: user.uid,
      summary: `Sessions revoked and fresh invite link created for ${user.email}`,
      reason: input.reason ?? null,
      requestId: ctx.requestId,
    });
    return { uid: user.uid, kind: "invite" as const, link: invite.invitePath };
  }
  const resetLink = await adminAuth().generatePasswordResetLink(user.email);
  await writeAuditNow({
    action: "user.reset_access",
    actor: actorOf(ctx),
    targetType: "user",
    targetId: user.uid,
    summary: `Sessions revoked and password reset link generated for ${user.email}`,
    reason: input.reason ?? null,
    requestId: ctx.requestId,
  });
  return { uid: user.uid, kind: "password_reset" as const, link: resetLink };
}

export async function updateMyProfile(ctx: CommandContext, input: z.output<typeof updateMyProfileSchema>) {
  const caller = ctx.caller!;
  await db().runTransaction(async (tx) => {
    const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    if (input.displayName) patch.displayName = input.displayName;
    if (input.preferredLocale) patch.preferredLocale = input.preferredLocale;
    if (caller.role === "customer" && caller.customerId) {
      const cRef = db().collection(COLLECTIONS.customerProfiles).doc(caller.customerId);
      const cPatch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
      if (input.displayName) cPatch.name = input.displayName;
      if (input.preferredLocale) cPatch.preferredLocale = input.preferredLocale;
      if (input.email !== undefined) cPatch.email = input.email ?? null;
      if (input.whatsappConsent !== undefined) {
        cPatch["whatsapp.consent"] = input.whatsappConsent ? "granted" : "revoked";
        cPatch["whatsapp.optedOut"] = !input.whatsappConsent;
        cPatch["whatsapp.source"] = "customer_portal";
        cPatch["whatsapp.updatedAt"] = FieldValue.serverTimestamp();
      }
      tx.update(cRef, cPatch);
    }
    tx.update(users().doc(caller.uid), patch);
    writeAudit(tx, { action: "user.self_update", actor: actorOf(ctx), targetType: "user", targetId: caller.uid, summary: "Own profile updated", after: input, requestId: ctx.requestId });
  });
  return { uid: caller.uid };
}
