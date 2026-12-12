import { DEFAULT_PROFILE_THEME } from "@lsc/constants";
import { profileButtonsSchema, profileThemeSchema, qrStyleSchema, type saveDigitalProfileSchema, z } from "@lsc/validation";
import { COLLECTIONS } from "@lsc/constants";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError, forbidden } from "../errors";
import { db } from "../firebase";

/**
 * Digital profiles (laptoprefix.in/<username>) for admin, staff and dealer accounts.
 *
 * - The public document `digitalProfiles/{username}` contains ONLY what the person chose to show:
 *   hidden phone/WhatsApp/email are never written there, so they can't leak.
 * - Usernames are unique (the username is the document id, claimed in a transaction) and a
 *   person can only edit their own profile; changing username releases the old one.
 */
const profiles = () => db().collection("digitalProfiles");
/** Only the business (admin) keeps a public digital profile; staff/dealer profiles are no longer served. */
const ROLES = new Set(["admin"]);

export interface PublicDigitalProfile {
  username: string;
  displayName: string;
  designation: string | null;
  company: string | null;
  about: string | null;
  photoUrl: string | null;
  coverUrl: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  website: string | null;
  role: string;
  logoUrl: string | null;
  theme: z.output<typeof profileThemeSchema>;
  buttons: z.output<typeof profileButtonsSchema>;
  socials: Partial<Record<"instagram" | "youtube" | "facebook" | "linkedin" | "x" | "telegram", string>>;
  customLinks: { id: string; label: string; url: string; icon: string }[];
  qrStyle: z.output<typeof qrStyleSchema> | null;
}

export async function getMyDigitalProfile(ctx: CommandContext) {
  const c = ctx.caller!;
  if (!ROLES.has(c.role)) throw forbidden();
  const user = await db().collection(COLLECTIONS.users).doc(c.uid).get();
  const username = (user.get("digitalProfile.username") as string | undefined) ?? null;
  const draft = (user.get("digitalProfile") as Record<string, unknown> | undefined) ?? null;
  return { username, profile: draft, suggestion: suggestUsername(c.displayName ?? c.email ?? "member") };
}

function suggestUsername(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "member"
  );
}

/** True when a media URL points into this user's own profiles/<uid>/ folder (plain or URL-encoded). */
export function ownsProfileMedia(url: string, uid: string): boolean {
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    return false;
  }
  if (decoded.includes("..")) return false;
  // Public profile photos are Firebase Storage download URLs; private-route paths are also accepted.
  if (/^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\//.test(decoded)) return decoded.includes(`/o/profiles/${uid}/`);
  if (/^https:\/\/storage\.googleapis\.com\/[^/]+\//.test(decoded)) return /^https:\/\/storage\.googleapis\.com\/[^/]+\/profiles\/[^/]+\//.test(decoded) && decoded.split("/")[5] === uid;
  return decoded.startsWith(`/api/media/profiles/${uid}/`) || decoded.startsWith(`profiles/${uid}/`);
}

export async function saveDigitalProfile(ctx: CommandContext, input: z.output<typeof saveDigitalProfileSchema>) {
  const c = ctx.caller!;
  if (!ROLES.has(c.role)) throw forbidden();
  // Storage download URLs encode the path ("profiles%2F<uid>%2F…"), so compare the decoded form.
  for (const [field, url] of [["photoUrl", input.photoUrl], ["coverUrl", input.coverUrl], ["logoUrl", input.logoUrl]] as const) {
    if (url && !ownsProfileMedia(url, c.uid)) {
      throw new AppError("VALIDATION_FAILED", "Please upload the photo again from this page.", { expose: true, fieldErrors: { [field]: ["Upload the photo again."] } });
    }
  }
  const actor = actorOf(ctx);
  const userRef = db().collection(COLLECTIONS.users).doc(c.uid);
  const newRef = profiles().doc(input.username);
  return db().runTransaction(async (tx) => {
    const [user, taken] = await Promise.all([tx.get(userRef), tx.get(newRef)]);
    if (taken.exists && taken.get("uid") !== c.uid) throw new AppError("CONFLICT", "That username is already taken. Please choose another.", { rule: "USERNAME_TAKEN", expose: true, fieldErrors: { username: ["That username is already taken."] } });
    const oldUsername = (user.get("digitalProfile.username") as string | undefined) ?? null;
    const pub: PublicDigitalProfile & { uid: string; published: boolean; updatedAt: FieldValue } = {
      uid: c.uid,
      username: input.username,
      role: c.role,
      displayName: input.displayName,
      designation: input.designation || null,
      company: input.company || null,
      about: input.about || null,
      photoUrl: input.photoUrl || null,
      coverUrl: input.coverUrl || null,
      // Only fields the person chose to show are ever written to the public document.
      phone: input.showPhone && input.phone ? input.phone : null,
      whatsapp: input.showWhatsapp && input.whatsapp ? input.whatsapp : null,
      email: input.showEmail && input.email ? input.email : null,
      website: input.website || null,
      logoUrl: input.logoUrl || null,
      theme: input.theme,
      buttons: input.buttons,
      socials: Object.fromEntries(Object.entries(input.socials).filter(([, v]) => !!v)) as PublicDigitalProfile["socials"],
      customLinks: input.customLinks,
      qrStyle: input.qrStyle ?? null,
      published: input.published,
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.set(newRef, pub);
    if (oldUsername && oldUsername !== input.username) tx.delete(profiles().doc(oldUsername));
    // The private copy (all values + visibility choices) lives on the user's own record.
    tx.set(userRef, { digitalProfile: { ...input, updatedAt: FieldValue.serverTimestamp() } }, { merge: true });
    writeAudit(tx, { action: "digitalProfile.save", actor, targetType: "user", targetId: c.uid, summary: `Digital profile saved (${input.username}${input.published ? "" : ", hidden"})`, before: oldUsername ? { username: oldUsername } : null, after: { username: input.username, published: input.published }, requestId: ctx.requestId });
    return { username: input.username, published: input.published };
  });
}

/** Public lookup for /<username>. Returns null when missing or hidden. */
export async function getPublicDigitalProfile(username: string): Promise<PublicDigitalProfile | null> {
  const u = username.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/.test(u)) return null;
  const snap = await profiles().doc(u).get();
  if (!snap.exists || snap.get("published") !== true) return null;
  const d = snap.data()!;
  // Staff and dealer profiles saved earlier stay in the database but are no longer shown publicly.
  if (d.role !== "admin") return null;
  return {
    username: u,
    displayName: d.displayName,
    designation: d.designation ?? null,
    company: d.company ?? null,
    about: d.about ?? null,
    photoUrl: d.photoUrl ?? null,
    coverUrl: d.coverUrl ?? null,
    phone: d.phone ?? null,
    whatsapp: d.whatsapp ?? null,
    email: d.email ?? null,
    website: d.website ?? null,
    role: d.role,
    logoUrl: d.logoUrl ?? null,
    // Profiles saved before the redesign have no design fields: fall back to the defaults.
    theme: profileThemeSchema.catch({ ...DEFAULT_PROFILE_THEME }).parse(d.theme ?? {}),
    buttons: profileButtonsSchema.catch({ call: true, whatsapp: true, email: true, website: true, save: true, share: true }).parse(d.buttons ?? {}),
    socials: (d.socials ?? {}) as PublicDigitalProfile["socials"],
    customLinks: Array.isArray(d.customLinks) ? d.customLinks : [],
    qrStyle: d.qrStyle ? qrStyleSchema.catch(null as never).parse(d.qrStyle) : null,
  };
}
