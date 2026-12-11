import { sanitizePermissions } from "@lsc/business-rules";
import {
  COLLECTIONS,
  DEALER_PERMISSIONS,
  DEFAULT_DEALER_PERMISSIONS,
  type DealerPermission,
  type InvitationRole,
  type InvitationStatus,
  type Locale,
  type Permission,
} from "@lsc/constants";
import type {
  AdminInvitationListItem,
  DealerInviteConfig,
  InvitationDoc,
  PublicInvitationView,
  UserDoc,
} from "@lsc/shared-types";
import type {
  acceptInvitationSchema,
  createDealerInvitationSchema,
  createStaffInvitationSchema,
  getInvitationByTokenSchema,
  listInvitationsSchema,
  regenerateInvitationSchema,
  revokeInvitationRecordSchema,
  z,
} from "@lsc/validation";
import type { DecodedIdToken } from "firebase-admin/auth";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { bumpSummary, inc } from "../aggregates";
import { writeAudit, writeSecurityEvent } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { randomToken, sha256 } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { reserveNumber } from "../ids";
import { enforceRateLimit } from "../ratelimit";
import { getSettings } from "../settings";
import { syncClaims } from "./users";

export const DEFAULT_INVITE_TTL_HOURS = 72;

const invitations = () => db().collection(COLLECTIONS.invitations);
const users = () => db().collection(COLLECTIONS.users);
const dealerProfiles = () => db().collection(COLLECTIONS.dealerProfiles);
const staffProfiles = () => db().collection(COLLECTIONS.staffProfiles);

const VALID_DEALER_PERMS = new Set<string>(DEALER_PERMISSIONS);

export function sanitizeDealerPermissions(input?: readonly string[] | null): DealerPermission[] {
  if (!input || input.length === 0) return [...DEFAULT_DEALER_PERMISSIONS];
  const out: DealerPermission[] = [];
  for (const p of input) {
    if (VALID_DEALER_PERMS.has(p) && !out.includes(p as DealerPermission)) {
      out.push(p as DealerPermission);
    }
  }
  return out;
}

/**
 * Check whether a dealer profile holds a specific dealer permission.
 * Matches Firestore rules `dealerCan(p)`: legacy profiles without a `dealerPermissions` field
 * inherit `DEFAULT_DEALER_PERMISSIONS`, while an explicit array (including `[]`) is enforced verbatim.
 */
export function hasDealerPermission(
  dealer: { dealerPermissions?: readonly DealerPermission[] | null } | null | undefined,
  perm: DealerPermission,
): boolean {
  if (!dealer) return false;
  if (Array.isArray(dealer.dealerPermissions)) {
    return dealer.dealerPermissions.includes(perm);
  }
  return DEFAULT_DEALER_PERMISSIONS.includes(perm);
}

function toMillis(ts: unknown): number | null {
  if (!ts) return null;
  if (typeof ts === "object" && ts !== null && "toMillis" in ts && typeof (ts as { toMillis: unknown }).toMillis === "function") {
    return (ts as { toMillis(): number }).toMillis();
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === "number" && Number.isFinite(ts)) return ts;
  return null;
}

function toIso(ts: unknown): string | null {
  const ms = toMillis(ts);
  return ms === null ? null : new Date(ms).toISOString();
}

/**
 * Pure helper that derives the effective invitation status from stored fields and current time.
 * Expired pending invitations remain queryable while immediately reporting "expired".
 */
export function computeEffectiveInvitationStatus(
  inv: {
    status?: string | null;
    used?: boolean | null;
    revokedAt?: unknown;
    acceptedAt?: unknown;
    expiresAt?: unknown;
  },
  nowMs: number = Date.now(),
): InvitationStatus {
  if (inv.status === "accepted" || inv.used === true || inv.acceptedAt) return "accepted";
  if (inv.status === "revoked" || inv.revokedAt) return "revoked";
  const exp = toMillis(inv.expiresAt);
  if (exp !== null && exp <= nowMs) return "expired";
  return "pending";
}

/** Build the invitation URL for sharing (never persisted in Firestore or logs). */
export function buildInviteUrl(rawToken: string, baseUrl?: string | null): string {
  const path = `/invite/${encodeURIComponent(rawToken)}`;
  const rawBase = (baseUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (!rawBase || !/^https?:\/\//i.test(rawBase)) return path;
  return `${rawBase}${path}`;
}

function assertAdmin(ctx: CommandContext) {
  if (!ctx.caller || ctx.caller.role !== "admin" || ctx.caller.status !== "active") {
    throw forbidden("Only active administrators can manage invitations.");
  }
}

function toAdminListItem(id: string, raw: Record<string, unknown>, nowMs: number): AdminInvitationListItem {
  const status = computeEffectiveInvitationStatus(raw, nowMs);
  const dealerConfig = (raw.dealerConfig ?? null) as DealerInviteConfig | null;
  const role: InvitationRole = raw.role === "dealer" ? "dealer" : "staff";
  return {
    id,
    role,
    status,
    email: String(raw.email ?? ""),
    displayName: String(raw.displayName ?? dealerConfig?.ownerName ?? raw.email ?? ""),
    phone: (raw.phone as string | null) ?? dealerConfig?.phone ?? null,
    designation: (raw.designation as AdminInvitationListItem["designation"]) ?? null,
    permissions: Array.isArray(raw.permissions) ? (raw.permissions as Permission[]) : [],
    businessName: dealerConfig?.businessName ?? null,
    businessType: dealerConfig?.businessType ?? null,
    discountBps: dealerConfig?.discountBps ?? null,
    dealerPermissions: dealerConfig?.dealerPermissions ?? [],
    notes: (raw.notes as string | null) ?? dealerConfig?.notes ?? null,
    createdAt: toIso(raw.createdAt) ?? new Date(0).toISOString(),
    createdByName: String(raw.createdByName ?? raw.createdBy ?? "Admin"),
    expiresAt: toIso(raw.expiresAt) ?? new Date(0).toISOString(),
    acceptedAt: toIso(raw.acceptedAt ?? raw.usedAt),
    acceptedByUid: (raw.acceptedByUid as string | null) ?? (raw.used ? (raw.uid as string | null) : null) ?? null,
    acceptedByEmail: (raw.acceptedByEmail as string | null) ?? (raw.used ? (raw.email as string | null) : null) ?? null,
    acceptedByName: (raw.acceptedByName as string | null) ?? null,
    revokedAt: toIso(raw.revokedAt),
    revokedByName: (raw.revokedByName as string | null) ?? null,
    revokeReason: (raw.revokeReason as string | null) ?? null,
    isLegacyPrecreated: Boolean(raw.isLegacyPrecreated ?? (raw.uid && raw.status === undefined)),
  };
}

/**
 * Create a secure Staff invitation link.
 * - Generates a 32-byte CSPRNG token and stores ONLY its SHA-256 hash.
 * - Prevents duplicate active invitations for the same email + role.
 * - Does not create or overwrite any Firebase Authentication password.
 */
export async function createStaffInvitation(ctx: CommandContext, input: z.output<typeof createStaffInvitationSchema>) {
  assertAdmin(ctx);
  const actor = actorOf(ctx);
  const email = input.email.trim().toLowerCase();
  const permissions = sanitizePermissions(input.permissions);
  if (permissions.length === 0) {
    throw new AppError("VALIDATION_FAILED", "Assign at least one valid staff permission.");
  }

  const rawToken = randomToken(32);
  const tokenHash = sha256(rawToken);
  const ttlHours = input.expiresInHours ?? DEFAULT_INVITE_TTL_HOURS;
  const nowMs = ctx.now.getTime();
  const expiresAt = Timestamp.fromMillis(nowMs + ttlHours * 3600_000);

  await db().runTransaction(async (tx) => {
    const [existingUsers, existingInvites] = await Promise.all([
      tx.get(users().where("email", "==", email).limit(5)),
      tx.get(invitations().where("email", "==", email).where("role", "==", "staff").limit(10)),
    ]);

    for (const uDoc of existingUsers.docs) {
      const u = uDoc.data() as UserDoc;
      if (u.deletedAt) continue;
      if (u.role === "admin") {
        throw new AppError("CONFLICT", "This email already belongs to an administrator account.");
      }
      if (u.status === "active" || u.status === "suspended") {
        throw new AppError("CONFLICT", `An account for ${email} already exists (${u.role}, ${u.status}). Manage it in Users instead.`);
      }
    }

    for (const invDoc of existingInvites.docs) {
      const effective = computeEffectiveInvitationStatus(invDoc.data(), nowMs);
      if (effective === "pending") {
        throw new AppError("CONFLICT", `A pending staff invitation already exists for ${email}. Revoke or regenerate it instead.`);
      }
    }

    const doc: Omit<InvitationDoc, "createdAt" | "expiresAt"> & { createdAt: unknown; expiresAt: Timestamp } = {
      id: tokenHash,
      tokenHash,
      role: "staff",
      status: "pending",
      email,
      displayName: input.displayName.trim(),
      phone: input.phone ?? null,
      designation: input.designation,
      permissions,
      dealerConfig: null,
      notes: input.notes ?? null,
      uid: null,
      isLegacyPrecreated: false,
      used: false,
      usedAt: null,
      expiresAt,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      createdByName: actor.name,
      acceptedAt: null,
      acceptedByUid: null,
      acceptedByEmail: null,
      acceptedByName: null,
      revokedAt: null,
      revokedBy: null,
      revokedByName: null,
      revokeReason: null,
      regeneratedFromId: null,
    };

    tx.create(invitations().doc(tokenHash), doc);
    writeAudit(tx, {
      action: "invitation.created",
      actor,
      targetType: "invitation",
      targetId: tokenHash,
      summary: `Staff invitation created for ${email} (${input.designation})`,
      after: { role: "staff", email, designation: input.designation, permissions, expiresAt: expiresAt.toDate().toISOString() },
      requestId: ctx.requestId,
    });
  });

  // Raw token is returned ONCE to the authenticated Admin and never stored or logged.
  return {
    invitationId: tokenHash,
    role: "staff" as const,
    email,
    displayName: input.displayName.trim(),
    invitePath: `/invite/${rawToken}`,
    inviteUrl: buildInviteUrl(rawToken),
    expiresAt: expiresAt.toDate().toISOString(),
    expiresInHours: ttlHours,
  };
}

/**
 * Create a secure Dealer invitation link with Admin-assigned business details,
 * permissions, and discount/configuration.
 */
export async function createDealerInvitation(ctx: CommandContext, input: z.output<typeof createDealerInvitationSchema>) {
  assertAdmin(ctx);
  const actor = actorOf(ctx);
  const email = input.email.trim().toLowerCase();
  const dealerPermissions = sanitizeDealerPermissions(input.dealerPermissions);
  if (dealerPermissions.length === 0) {
    throw new AppError("VALIDATION_FAILED", "Assign at least one valid dealer permission.");
  }

  const rawToken = randomToken(32);
  const tokenHash = sha256(rawToken);
  const ttlHours = input.expiresInHours ?? DEFAULT_INVITE_TTL_HOURS;
  const nowMs = ctx.now.getTime();
  const expiresAt = Timestamp.fromMillis(nowMs + ttlHours * 3600_000);

  const dealerConfig: DealerInviteConfig = {
    businessName: input.businessName.trim(),
    ownerName: input.ownerName.trim(),
    phone: input.phone ?? null,
    address: input.address ?? null,
    city: input.city ?? null,
    businessType: input.businessType,
    discountBps: input.discountBps,
    dealerPermissions,
    notes: input.notes ?? null,
  };

  await db().runTransaction(async (tx) => {
    const [existingUsers, existingInvites] = await Promise.all([
      tx.get(users().where("email", "==", email).limit(5)),
      tx.get(invitations().where("email", "==", email).where("role", "==", "dealer").limit(10)),
    ]);

    for (const uDoc of existingUsers.docs) {
      const u = uDoc.data() as UserDoc;
      if (u.deletedAt) continue;
      if (u.role === "admin") {
        throw new AppError("CONFLICT", "This email already belongs to an administrator account.");
      }
      if (u.status === "active" || u.status === "suspended") {
        throw new AppError("CONFLICT", `An account for ${email} already exists (${u.role}, ${u.status}). Manage it in Users instead.`);
      }
    }

    for (const invDoc of existingInvites.docs) {
      const effective = computeEffectiveInvitationStatus(invDoc.data(), nowMs);
      if (effective === "pending") {
        throw new AppError("CONFLICT", `A pending dealer invitation already exists for ${email}. Revoke or regenerate it instead.`);
      }
    }

    const doc: Omit<InvitationDoc, "createdAt" | "expiresAt"> & { createdAt: unknown; expiresAt: Timestamp } = {
      id: tokenHash,
      tokenHash,
      role: "dealer",
      status: "pending",
      email,
      displayName: input.ownerName.trim(),
      phone: input.phone ?? null,
      designation: null,
      permissions: [],
      dealerConfig,
      notes: input.notes ?? null,
      uid: null,
      isLegacyPrecreated: false,
      used: false,
      usedAt: null,
      expiresAt,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      createdByName: actor.name,
      acceptedAt: null,
      acceptedByUid: null,
      acceptedByEmail: null,
      acceptedByName: null,
      revokedAt: null,
      revokedBy: null,
      revokedByName: null,
      revokeReason: null,
      regeneratedFromId: null,
    };

    tx.create(invitations().doc(tokenHash), doc);
    writeAudit(tx, {
      action: "invitation.created",
      actor,
      targetType: "invitation",
      targetId: tokenHash,
      summary: `Dealer invitation created for ${input.businessName.trim()} (${email})`,
      after: {
        role: "dealer",
        email,
        businessName: dealerConfig.businessName,
        businessType: dealerConfig.businessType,
        discountBps: dealerConfig.discountBps,
        dealerPermissions,
        expiresAt: expiresAt.toDate().toISOString(),
      },
      requestId: ctx.requestId,
    });
  });

  return {
    invitationId: tokenHash,
    role: "dealer" as const,
    email,
    displayName: input.ownerName.trim(),
    businessName: input.businessName.trim(),
    invitePath: `/invite/${rawToken}`,
    inviteUrl: buildInviteUrl(rawToken),
    expiresAt: expiresAt.toDate().toISOString(),
    expiresInHours: ttlHours,
  };
}

/** Admin lists all invitations with effective computed status (never exposing secrets). */
export async function listInvitations(ctx: CommandContext, input: z.output<typeof listInvitationsSchema>) {
  assertAdmin(ctx);
  const nowMs = ctx.now.getTime();
  const snap = await invitations().orderBy("createdAt", "desc").limit(input.limit).get();
  let items = snap.docs
    .map((d) => toAdminListItem(d.id, d.data(), nowMs))
    .filter((item) => item.role === "staff" || item.role === "dealer");

  if (input.role) items = items.filter((i) => i.role === input.role);
  if (input.status) items = items.filter((i) => i.status === input.status);

  return { items };
}

/** Admin revokes a pending (or expired) invitation so it can never be accepted. */
export async function revokeInvitation(ctx: CommandContext, input: z.output<typeof revokeInvitationRecordSchema>) {
  assertAdmin(ctx);
  const actor = actorOf(ctx);
  const ref = invitations().doc(input.invitationId);

  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Invitation");
    const data = snap.data()!;
    const effective = computeEffectiveInvitationStatus(data, ctx.now.getTime());
    if (effective === "accepted") {
      throw new AppError("CONFLICT", "Accepted invitations cannot be revoked. Suspend or deactivate the user account instead.");
    }
    if (effective === "revoked") {
      throw new AppError("CONFLICT", "This invitation has already been revoked.");
    }

    tx.update(ref, {
      status: "revoked",
      revokedAt: FieldValue.serverTimestamp(),
      revokedBy: actor.uid,
      revokedByName: actor.name,
      revokeReason: input.reason ?? null,
    });
    writeAudit(tx, {
      action: "invitation.revoked",
      actor,
      targetType: "invitation",
      targetId: ref.id,
      summary: `Invitation revoked for ${String(data.email ?? "")} (${String(data.role ?? "")})`,
      reason: input.reason ?? null,
      requestId: ctx.requestId,
    });
  });

  return { invitationId: input.invitationId, status: "revoked" as const };
}

/**
 * Admin regenerates an expired, revoked, or pending invitation with a brand-new 32-byte token.
 * Atomically revokes the previous record (if still pending) and ensures no duplicate active invite.
 */
export async function regenerateInvitation(ctx: CommandContext, input: z.output<typeof regenerateInvitationSchema>) {
  assertAdmin(ctx);
  const actor = actorOf(ctx);
  const oldRef = invitations().doc(input.invitationId);

  const rawToken = randomToken(32);
  const newTokenHash = sha256(rawToken);
  const ttlHours = input.expiresInHours ?? DEFAULT_INVITE_TTL_HOURS;
  const nowMs = ctx.now.getTime();
  const expiresAt = Timestamp.fromMillis(nowMs + ttlHours * 3600_000);

  const meta = await db().runTransaction(async (tx) => {
    const oldSnap = await tx.get(oldRef);
    if (!oldSnap.exists) throw notFound("Invitation");
    const oldData = oldSnap.data()!;
    const oldEffective = computeEffectiveInvitationStatus(oldData, nowMs);
    if (oldEffective === "accepted") {
      throw new AppError("CONFLICT", "This invitation has already been accepted and cannot be regenerated.");
    }

    const email = String(oldData.email ?? "").trim().toLowerCase();
    const role: InvitationRole = oldData.role === "dealer" ? "dealer" : "staff";
    const isLegacy = Boolean(oldData.isLegacyPrecreated ?? (oldData.uid && oldData.status === undefined));

    const [existingUsers, siblingInvites] = await Promise.all([
      tx.get(users().where("email", "==", email).limit(5)),
      tx.get(invitations().where("email", "==", email).where("role", "==", role).limit(10)),
    ]);

    for (const uDoc of existingUsers.docs) {
      const u = uDoc.data() as UserDoc;
      if (u.deletedAt) continue;
      if (isLegacy && oldData.uid && u.uid === oldData.uid) {
        if (u.status !== "invited") {
          throw new AppError("CONFLICT", "This user account has already been activated.");
        }
        continue;
      }
      if (u.role === "admin") throw new AppError("CONFLICT", "This email already belongs to an administrator account.");
      if (u.status === "active" || u.status === "suspended") {
        throw new AppError("CONFLICT", `An account for ${email} already exists (${u.role}, ${u.status}).`);
      }
    }

    for (const sib of siblingInvites.docs) {
      if (sib.id === oldRef.id) continue;
      if (computeEffectiveInvitationStatus(sib.data(), nowMs) === "pending") {
        throw new AppError("CONFLICT", `Another pending ${role} invitation already exists for ${email}.`);
      }
    }

    if (oldEffective === "pending") {
      tx.update(oldRef, {
        status: "revoked",
        revokedAt: FieldValue.serverTimestamp(),
        revokedBy: actor.uid,
        revokedByName: actor.name,
        revokeReason: "Regenerated by administrator",
      });
    }

    const dealerConfig = (oldData.dealerConfig ?? null) as DealerInviteConfig | null;
    const displayName = String(oldData.displayName ?? dealerConfig?.ownerName ?? email);
    const permissions = role === "staff" ? sanitizePermissions((oldData.permissions as string[]) ?? []) : [];

    tx.create(invitations().doc(newTokenHash), {
      id: newTokenHash,
      tokenHash: newTokenHash,
      role,
      status: "pending",
      email,
      displayName,
      phone: (oldData.phone as string | null) ?? dealerConfig?.phone ?? null,
      designation: role === "staff" ? ((oldData.designation as InvitationDoc["designation"]) ?? "technician") : null,
      permissions,
      dealerConfig: role === "dealer" ? dealerConfig : null,
      notes: (oldData.notes as string | null) ?? null,
      uid: isLegacy ? ((oldData.uid as string | null) ?? null) : null,
      isLegacyPrecreated: isLegacy,
      used: false,
      usedAt: null,
      expiresAt,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      createdByName: actor.name,
      acceptedAt: null,
      acceptedByUid: null,
      acceptedByEmail: null,
      acceptedByName: null,
      revokedAt: null,
      revokedBy: null,
      revokedByName: null,
      revokeReason: null,
      regeneratedFromId: oldRef.id,
    });

    writeAudit(tx, {
      action: "invitation.regenerated",
      actor,
      targetType: "invitation",
      targetId: newTokenHash,
      summary: `Regenerated ${role} invitation for ${email}`,
      before: { previousInvitationId: oldRef.id, previousStatus: oldEffective },
      after: { invitationId: newTokenHash, expiresAt: expiresAt.toDate().toISOString() },
      requestId: ctx.requestId,
    });

    return { role, email, displayName, businessName: dealerConfig?.businessName ?? null };
  });

  return {
    invitationId: newTokenHash,
    role: meta.role,
    email: meta.email,
    displayName: meta.displayName,
    businessName: meta.businessName,
    invitePath: `/invite/${rawToken}`,
    inviteUrl: buildInviteUrl(rawToken),
    expiresAt: expiresAt.toDate().toISOString(),
    expiresInHours: ttlHours,
  };
}

/**
 * Public read-only verification of an invitation token for rendering `/invite/[token]`.
 * Rate-limited and returns only non-sensitive invitation metadata (never hashes or permissions).
 */
export async function getInvitationByToken(
  ctx: CommandContext,
  input: z.output<typeof getInvitationByTokenSchema>,
): Promise<PublicInvitationView> {
  await enforceRateLimit("invite-view", ctx.ip ?? "anon", 60, 900);
  const tokenHash = sha256(input.token);
  const snap = await invitations().doc(tokenHash).get();
  if (!snap.exists) {
    return {
      status: "invalid",
      role: null,
      email: null,
      displayName: null,
      businessName: null,
      designation: null,
      expiresAt: null,
      acceptedAt: null,
      revokedAt: null,
      isLegacyPrecreated: false,
    };
  }
  const data = snap.data()!;
  const status = computeEffectiveInvitationStatus(data, ctx.now.getTime());
  const role: InvitationRole = data.role === "dealer" ? "dealer" : "staff";
  const dealerConfig = (data.dealerConfig ?? null) as DealerInviteConfig | null;
  const isLegacyPrecreated = Boolean(data.isLegacyPrecreated ?? (data.uid && data.status === undefined));

  return {
    status,
    role,
    email: String(data.email ?? ""),
    displayName: String(data.displayName ?? dealerConfig?.ownerName ?? ""),
    businessName: dealerConfig?.businessName ?? null,
    designation: role === "staff" ? ((data.designation as PublicInvitationView["designation"]) ?? "technician") : null,
    expiresAt: toIso(data.expiresAt),
    acceptedAt: toIso(data.acceptedAt ?? data.usedAt),
    revokedAt: toIso(data.revokedAt),
    isLegacyPrecreated,
  };
}

/**
 * Atomically accept a Staff or Dealer invitation for the currently authenticated Firebase user.
 * Security guarantees:
 * 1. Requires a valid Firebase ID token (`access: { kind: "token" }`).
 * 2. Requires `decodedToken.email_verified === true`.
 * 3. Strictly binds `decodedToken.email` (lowercased) === `invitation.email`.
 * 4. Validates status, expiry, single-use, and non-revocation inside a Firestore transaction.
 * 5. Never overwrites any Firebase Auth password.
 * 6. Assigns ONLY the Admin-approved role, permissions, and dealer config from Firestore.
 */
export async function acceptInvitation(
  ctx: CommandContext,
  input: z.output<typeof acceptInvitationSchema>,
  decodedToken: DecodedIdToken,
) {
  await enforceRateLimit("invite-accept", decodedToken.uid, 20, 900);

  const authEmail = (decodedToken.email ?? "").trim().toLowerCase();
  if (!authEmail) {
    throw new AppError("FORBIDDEN", "Your signed-in account does not have an email address.");
  }
  if (decodedToken.email_verified !== true) {
    throw new AppError(
      "BUSINESS_RULE",
      "Please verify your email address before accepting this invitation. Check your inbox and click the verification link, then click Refresh.",
      { rule: "EMAIL_NOT_VERIFIED" },
    );
  }

  const tokenHash = sha256(input.token);
  const invRef = invitations().doc(tokenHash);
  const nowMs = ctx.now.getTime();

  const activated = await db().runTransaction(async (tx) => {
    const invSnap = await tx.get(invRef);
    if (!invSnap.exists) {
      throw new AppError("NOT_FOUND", "This invitation link is invalid.");
    }
    const inv = invSnap.data()!;
    const effective = computeEffectiveInvitationStatus(inv, nowMs);
    if (effective === "accepted") {
      throw new AppError("CONFLICT", "This invitation has already been accepted.");
    }
    if (effective === "revoked") {
      throw new AppError("BUSINESS_RULE", "This invitation has been revoked by an administrator.", { rule: "INVITE_REVOKED" });
    }
    if (effective === "expired") {
      throw new AppError("BUSINESS_RULE", "This invitation has expired. Ask the administrator to regenerate it.", { rule: "INVITE_EXPIRED" });
    }

    const invitedEmail = String(inv.email ?? "").trim().toLowerCase();
    if (!invitedEmail || authEmail !== invitedEmail) {
      await writeSecurityEvent("invite_email_mismatch", {
        uid: decodedToken.uid,
        invitationId: tokenHash,
        role: inv.role ?? null,
      });
      throw new AppError(
        "FORBIDDEN",
        `This invitation was issued for ${invitedEmail}. Please sign in with that exact email address.`,
      );
    }

    const role: InvitationRole = inv.role === "dealer" ? "dealer" : inv.role === "staff" ? "staff" : (null as never);
    if (role !== "staff" && role !== "dealer") {
      throw new AppError("FORBIDDEN", "Invalid invitation role.");
    }

    const userRef = users().doc(decodedToken.uid);
    const userSnap = await tx.get(userRef);

    if (userSnap.exists) {
      const existing = userSnap.data() as UserDoc;
      if (existing.deletedAt) {
        throw new AppError("FORBIDDEN", "This account has been deactivated and cannot accept invitations.");
      }
      if (existing.role === "admin") {
        throw new AppError("CONFLICT", "Administrator accounts cannot accept staff or dealer invitations.");
      }
      if (existing.status === "suspended" || existing.status === "deactivated") {
        throw new AppError("ACCOUNT_INACTIVE", "This account is suspended or deactivated. Contact an administrator.");
      }
      if (existing.status === "active") {
        throw new AppError("CONFLICT", `Your account is already active as ${existing.role}.`);
      }
      if (existing.status === "invited" && existing.role !== role) {
        throw new AppError("CONFLICT", `This account is already pending activation as ${existing.role}.`);
      }
    }

    const dealerConfig = (inv.dealerConfig ?? null) as DealerInviteConfig | null;
    const displayName =
      input.displayName?.trim() ||
      String(inv.displayName ?? dealerConfig?.ownerName ?? decodedToken.name ?? authEmail.split("@")[0] ?? "User").trim();

    let dealerId: string | null = null;
    let dealerCode: string | null = null;
    let permissions: Permission[] = [];
    let dealerPermissions: DealerPermission[] = [];

    if (role === "staff") {
      permissions = sanitizePermissions(Array.isArray(inv.permissions) ? (inv.permissions as string[]) : []);
      if (permissions.length === 0) {
        throw new AppError("BUSINESS_RULE", "This staff invitation has no valid permissions assigned.");
      }
      const designation = (inv.designation as UserDoc["designation"]) ?? "technician";
      const phone = (inv.phone as string | null) ?? null;

      const userPayload = {
        uid: decodedToken.uid,
        role: "staff" as const,
        status: "active" as const,
        displayName,
        email: invitedEmail,
        phone,
        permissions,
        preferredLocale: "en" as Locale,
        designation,
        customerId: null,
        dealerId: null,
        deletedAt: null,
        deletedBy: null,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: decodedToken.uid,
        ...(userSnap.exists ? {} : { createdAt: FieldValue.serverTimestamp(), createdBy: String(inv.createdBy ?? "admin") }),
      };
      tx.set(userRef, userPayload, { merge: true });

      tx.set(
        staffProfiles().doc(decodedToken.uid),
        {
          id: decodedToken.uid,
          name: displayName,
          email: invitedEmail,
          phone: phone ?? null,
          designation,
          status: "active",
          updatedAt: FieldValue.serverTimestamp(),
          ...(userSnap.exists ? {} : { activeJobs: 0, availability: "available", createdAt: FieldValue.serverTimestamp(), createdBy: String(inv.createdBy ?? "admin") }),
        },
        { merge: true },
      );

      if (!userSnap.exists) {
        bumpSummary(tx, { totals: { staff: inc(1) } });
      }
    } else {
      const existingDealerId = userSnap.exists ? (userSnap.get("dealerId") as string | null) : null;
      if (existingDealerId || !dealerConfig) {
        // Legacy pre-created dealer invite with an existing linked dealerId
        if (!existingDealerId) {
          throw new AppError("BUSINESS_RULE", "Dealer invitation configuration is missing. Ask the administrator to issue a new invite.");
        }
        dealerId = existingDealerId;
        const storedPerms = dealerConfig?.dealerPermissions ?? (userSnap.get("dealerPermissions") as string[] | undefined);
        dealerPermissions = sanitizeDealerPermissions(storedPerms);
        tx.set(
          dealerProfiles().doc(dealerId),
          { status: "active", uid: decodedToken.uid, dealerPermissions, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        );
        tx.set(
          userRef,
          {
            uid: decodedToken.uid,
            role: "dealer" as const,
            status: "active" as const,
            displayName,
            email: invitedEmail,
            permissions: [],
            dealerPermissions,
            dealerId,
            customerId: null,
            deletedAt: null,
            deletedBy: null,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      } else {
        dealerPermissions = sanitizeDealerPermissions(dealerConfig.dealerPermissions);
        const settings = await getSettings(tx);
        const number = await reserveNumber(tx, "dealer", settings.numbering.dealer, ctx.now);
        const dealerRef = dealerProfiles().doc();
        number.commit();
        dealerId = dealerRef.id;
        dealerCode = number.code;

        tx.create(dealerRef, {
          id: dealerRef.id,
          code: number.code,
          uid: decodedToken.uid,
          businessName: dealerConfig.businessName,
          ownerName: displayName,
          phone: dealerConfig.phone ?? "",
          email: invitedEmail,
          address: dealerConfig.address ?? "",
          city: dealerConfig.city ?? "",
          businessType: dealerConfig.businessType,
          status: "active",
          discountBps: dealerConfig.discountBps,
          dealerPermissions,
          notes: dealerConfig.notes ?? null,
          balancePaise: 0,
          totalSubmissions: 0,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          createdBy: String(inv.createdBy ?? "admin"),
        });

        tx.set(
          userRef,
          {
            uid: decodedToken.uid,
            role: "dealer" as const,
            status: "active" as const,
            displayName,
            email: invitedEmail,
            phone: dealerConfig.phone ?? null,
            permissions: [],
            dealerPermissions,
            preferredLocale: "en" as Locale,
            customerId: null,
            dealerId: dealerRef.id,
            designation: null,
            deletedAt: null,
            deletedBy: null,
            updatedAt: FieldValue.serverTimestamp(),
            updatedBy: decodedToken.uid,
            ...(userSnap.exists ? {} : { createdAt: FieldValue.serverTimestamp(), createdBy: String(inv.createdBy ?? "admin") }),
          },
          { merge: true },
        );

        bumpSummary(tx, { totals: { dealers: inc(1) } });
      }
    }

    tx.update(invRef, {
      status: "accepted",
      used: true,
      usedAt: FieldValue.serverTimestamp(),
      acceptedAt: FieldValue.serverTimestamp(),
      acceptedByUid: decodedToken.uid,
      acceptedByEmail: authEmail,
      acceptedByName: displayName,
    });

    writeAudit(tx, {
      action: "invitation.accepted",
      actor: { uid: decodedToken.uid, name: displayName, role },
      targetType: "invitation",
      targetId: tokenHash,
      summary: `${role} invitation accepted by ${authEmail}`,
      after: {
        uid: decodedToken.uid,
        role,
        email: authEmail,
        ...(role === "staff" ? { permissions } : { dealerId, dealerCode, dealerPermissions }),
      },
      requestId: ctx.requestId,
    });

    return {
      uid: decodedToken.uid,
      role,
      email: authEmail,
      displayName,
      permissions,
      dealerId,
      dealerCode,
    };
  });

  await syncClaims(activated.uid, {
    role: activated.role,
    status: "active",
    permissions: activated.permissions,
    customerId: null,
    dealerId: activated.dealerId,
  });

  return {
    uid: activated.uid,
    role: activated.role,
    email: activated.email,
    displayName: activated.displayName,
    dealerId: activated.dealerId,
    dealerCode: activated.dealerCode,
  };
}
