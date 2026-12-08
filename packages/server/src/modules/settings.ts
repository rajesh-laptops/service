import { settingsUpdateSchema, type z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { db } from "../firebase";
import type { BusinessSettingsDoc } from "@lsc/shared-types";
import { mergeSettings, settingsRef } from "../settings";

/** Validated, audited settings update. Each section replaces its previous value. */
export async function updateBusinessSettings(ctx: CommandContext, input: z.output<typeof settingsUpdateSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(settingsRef());
    const before = mergeSettings(snap.data());
    const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid };
    for (const [k, v] of Object.entries(input)) {
      if (v === undefined) continue;
      // Sections edited from several screens are merged so one form never wipes another's fields.
      patch[k] = k === "attendance" ? { ...before.attendance, ...(v as object) } : v;
    }
    tx.set(settingsRef(), patch, { merge: true });
    writeAudit(tx, {
      action: "settings.update",
      actor,
      targetType: "settings",
      targetId: "main",
      summary: `Updated: ${Object.keys(input).join(", ")}`,
      before: Object.fromEntries(Object.keys(input).map((k) => [k, (before as unknown as Record<string, unknown>)[k] ?? null])),
      after: input,
      requestId: ctx.requestId,
    });
    return { updated: Object.keys(input) };
  });
}

/** Public, non-sensitive business profile for the website. */
export async function getPublicBusinessProfile() {
  const raw = (await settingsRef().get()).data() as Partial<BusinessSettingsDoc> | undefined;
  const s = mergeSettings(raw);
  const p = s.profile;
  const confirmedShopNumber = p?.shopNumberConfirmed && p?.shopNumber?.trim() ? p.shopNumber.trim() : null;
  return {
    configured: !!p,
    businessName: p?.businessName ?? null,
    tagline: p?.tagline ?? null,
    phone: p?.phone ?? null,
    alternatePhone: p?.alternatePhone ?? null,
    thirdPhone: p?.thirdPhone ?? null,
    whatsappNumber: p?.whatsappNumber ?? null,
    email: p?.email ?? null,
    shopNumber: confirmedShopNumber,
    shopNumberConfirmed: Boolean(confirmedShopNumber),
    streetAddress: p ? [confirmedShopNumber, p.address].filter(Boolean).join(", ") : null,
    landmark: p?.landmark ?? null,
    city: p?.city ?? null,
    state: p?.state ?? null,
    pincode: p?.pincode ?? null,
    address: p ? [confirmedShopNumber, p.address, p.landmark, p.city, `${p.state} ${p.pincode}`].filter(Boolean).join(", ") : null,
    mapUrl: p?.mapUrl ?? null,
    mapEmbedUrl: p?.mapEmbedUrl ?? null,
    youtubeUrl: p?.youtubeUrl ?? null,
    facebookUrl: p?.facebookUrl ?? null,
    instagramUrl: p?.instagramUrl ?? null,
    linkedinUrl: p?.linkedinUrl ?? null,
    xUrl: p?.xUrl ?? null,
    telegramUrl: p?.telegramUrl ?? null,
    // Facts are published only after the owner saved them — built-in defaults are never shown as real.
    workingHours: raw?.workingHours ?? null,
    holidays: s.holidays,
    slots: s.booking.slots,
    maxDaysAhead: s.booking.maxDaysAhead,
    warrantyDays: typeof raw?.warranty?.defaultDays === "number" ? raw.warranty.defaultDays : null,
  };
}
