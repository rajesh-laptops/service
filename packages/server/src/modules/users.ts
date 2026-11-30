import { sanitizePermissions } from "@lsc/business-rules";
import { COLLECTIONS, DEFAULT_STAFF_PERMISSIONS, PERMISSIONS, type AccountStatus, type Locale, type Permission, type UserRole } from "@lsc/constants";
import type { UserDoc } from "@lsc/shared-types";
import {
  completeInvitationSchema,
  createManagedUserSchema,
  registerStaffSchema,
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
  return {
    uid: d.uid,
    role: d.role,
    status: d.status,
    permissions: d.role === "staff" ? sanitizePermissions(d.permissions ?? []) : [],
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
 * Called after every sign-in. For phone (OTP) users without a profile, links or creates the
 * customer profile by verified phone number and grants the customer role. Never grants any
 * other role — staff, dealer and admin accounts are created by an Admin only.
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

  // Only staff, dealer and admin accounts exist. Customers track repairs with Service ID + OTP
  // and never get a user profile, so an unknown token is rejected (and recorded).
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

/**
 * One-time bootstrap of the first Admin. Refuses to run once any admin exists. Run only from a
 * trusted shell (`pnpm bootstrap:admin`) with server credentials — it is not exposed over HTTP.
 */
export async function bootstrapFirstAdmin(input: { email: string; password: string; displayName: string; phone?: string }): Promise<{ uid: string }> {
  const existing = await users().where("role", "==", "admin").limit(1).get();
  if (!existing.empty) throw new AppError("CONFLICT", "An admin already exists. Use the Admin portal to create more users.");
  if (input.password.length < 10) throw new AppError("VALIDATION_FAILED", "Password must be at least 10 characters.");
  const record = await adminAuth().createUser({ email: input.email, password: input.password, displayName: input.displayName, emailVerified: true });
  const user = {
    uid: record.uid,
    role: "admin" as const,
    status: "active" as const,
    displayName: input.displayName,
    email: input.email.toLowerCase(),
    phone: input.phone ?? null,
    permissions: [...PERMISSIONS],
    preferredLocale: "en" as const,
    customerId: null,
    dealerId: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  await users().doc(record.uid).set(user);
  await syncClaims(record.uid, { ...user, permissions: [] });
  await writeAuditNow({ action: "user.bootstrap_admin", actor: { uid: "system", name: "Bootstrap", role: "system" }, targetType: "user", targetId: record.uid, summary: `First admin ${input.email} created` });
  return { uid: record.uid };
}

/* --------------------------- managed user accounts ------------------------- */

async function createInvitation(uid: string, email: string, role: UserRole, createdBy: string) {
  const token = randomToken(32);
  await db().collection(COLLECTIONS.invitations).doc(sha256(token)).set({
    uid,
    email,
    role,
    createdBy,
    used: false,
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_TTL_HOURS * 3600_000),
    createdAt: FieldValue.serverTimestamp(),
  });
  // Only the hash is stored; the raw token exists only in the link returned once to the Admin.
  return { invitePath: `/invite/${token}`, expiresInHours: INVITE_TTL_HOURS };
}

export async function createManagedUser(ctx: CommandContext, input: z.output<typeof createManagedUserSchema>) {
  let record;
  try {
    record = await adminAuth().createUser({ email: input.email, displayName: input.displayName, password: randomToken(24), disabled: false });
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
    email: input.email,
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
        email: input.email,
        phone: input.phone,
        designation: input.designation,
        status: "invited",
        activeJobs: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    writeAudit(tx, { action: "user.create", actor: actorOf(ctx), targetType: "user", targetId: record.uid, summary: `${input.role} ${input.email} invited`, after: { role: input.role, permissions }, requestId: ctx.requestId });
  });
  await syncClaims(record.uid, user);
  const invite = await createInvitation(record.uid, input.email, input.role, ctx.caller!.uid);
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
  const invite = await createInvitation(user.uid, user.email ?? "", user.role, ctx.caller!.uid);
  await writeAuditNow({ action: "user.invitation_resent", actor: actorOf(ctx), targetType: "user", targetId: user.uid, summary: `Invitation re-issued to ${user.email}`, requestId: ctx.requestId });
  return invite;
}

export async function completeInvitation(ctx: CommandContext, input: z.output<typeof completeInvitationSchema>) {
  const ref = db().collection(COLLECTIONS.invitations).doc(sha256(input.token));
  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError("NOT_FOUND", "This invitation link is invalid.");
    const inv = snap.data()!;
    if (inv.used) throw new AppError("CONFLICT", "This invitation has already been used.");
    if ((inv.expiresAt as Timestamp).toMillis() < Date.now()) throw new AppError("BUSINESS_RULE", "This invitation has expired. Ask the admin to resend it.", { rule: "INVITE_EXPIRED" });
    const userRef = users().doc(inv.uid as string);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists || (userSnap.get("status") as AccountStatus) !== "invited") throw new AppError("CONFLICT", "This account is not awaiting activation.");
    tx.update(ref, { used: true, usedAt: FieldValue.serverTimestamp() });
    tx.update(userRef, { status: "active", updatedAt: FieldValue.serverTimestamp() });
    if (userSnap.get("role") === "staff") tx.update(db().collection(COLLECTIONS.staffProfiles).doc(inv.uid as string), { status: "active" });
    if (userSnap.get("dealerId")) tx.update(db().collection(COLLECTIONS.dealerProfiles).doc(userSnap.get("dealerId") as string), { status: "active" });
    writeAudit(tx, { action: "user.invitation_completed", actor: { uid: inv.uid as string, name: inv.email as string, role: inv.role as UserRole }, targetType: "user", targetId: inv.uid as string, summary: "Invitation accepted", requestId: ctx.requestId });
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
    if (before.role === "customer") throw new AppError("FORBIDDEN", "Customer profiles are managed from Customers.");
    const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp(), updatedBy: ctx.caller!.uid };
    if (input.displayName) patch.displayName = input.displayName;
    if (input.phone) patch.phone = input.phone;
    if (input.designation) patch.designation = input.designation;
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
