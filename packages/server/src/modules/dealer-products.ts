/**
 * Dealer laptop sales & promotion (Module A).
 *
 * A catalogue + enquiry platform ONLY: nothing here creates an order, a reservation, a payment,
 * a booking or a repair record. Every state change is validated against @lsc/business-rules,
 * scoped to the verified caller (never a client-supplied dealerId), audited, and recorded in the
 * listing's dealer-visible history.
 */
import {
  canApplyProductAction,
  canTransitionEnquiry,
  changedReapprovalFields,
  filterPublicProducts,
  isProductPublic,
  istDayKey,
  productDiscountPercent,
  productSlug,
  type ProductAction,
  type PublicProductPage,
} from "@lsc/business-rules";
export { filterPublicProducts, type PublicProductPage } from "@lsc/business-rules";
import { COLLECTIONS, type ProductApprovalStatus, type ProductEventType } from "@lsc/constants";
import type { Actor, DealerProductDoc, DealerProfile, ProductEnquiryDoc, PublicProduct } from "@lsc/shared-types";
import type {
  archiveDealerProductSchema,
  deleteDealerProductSchema,
  dealerProductAvailabilitySchema,
  dealerProductPublicationSchema,
  dealerProductRefSchema,
  duplicateDealerProductSchema,
  listPublicProductsSchema,
  productSlugSchema,
  recordProductEventSchema,
  reviewDealerProductSchema,
  saveDealerProductSchema,
  submitProductEnquirySchema,
  updateProductEnquirySchema,
  z,
} from "@lsc/validation";
import { FieldValue, Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type Caller, type CommandContext } from "../context";
import { deterministicId, sha256 } from "../crypto";
import { AppError, assertRule, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";

const products = () => db().collection(COLLECTIONS.dealerProducts);
const enquiries = () => db().collection(COLLECTIONS.productEnquiries);
const dealers = () => db().collection(COLLECTIONS.dealerProfiles);

/** Upper bound of public listings held in one catalogue snapshot (filtered in memory). */
export const PUBLIC_SNAPSHOT_LIMIT = 500;

type ProductRow = DealerProductDoc;

/* --------------------------------- helpers ---------------------------------- */

function isStaffManager(c: Caller): boolean {
  return c.role === "admin" || (c.role === "staff" && c.permissions.includes("dealers.manage"));
}

/** Dealer callers must be linked to an active dealer profile; returns that profile. */
async function activeDealerOf(ctx: CommandContext): Promise<{ did: string; profile: DealerProfile }> {
  const c = ctx.caller;
  if (!c || c.role !== "dealer" || !c.dealerId) throw forbidden();
  const snap = await dealers().doc(c.dealerId).get();
  const profile = snap.data() as DealerProfile | undefined;
  if (!profile || profile.status !== "active") throw new AppError("ACCOUNT_INACTIVE", "Your dealer account is not active. Contact the administrator.");
  return { did: c.dealerId, profile };
}

/** Load a product inside a transaction and confirm the caller may act on it. Other dealers get NOT_FOUND (no existence leak). */
async function loadForCaller(tx: Transaction, ctx: CommandContext, productId: string, allowStaff: boolean): Promise<{ ref: DocumentReference; p: ProductRow }> {
  const c = ctx.caller!;
  const ref = products().doc(productId);
  const snap = await tx.get(ref);
  if (!snap.exists) throw notFound("Listing");
  const p = snap.data() as ProductRow;
  if (c.role === "dealer") {
    if (!c.dealerId || p.dealerId !== c.dealerId) throw notFound("Listing");
  } else if (!allowStaff || !isStaffManager(c)) {
    throw forbidden();
  }
  return { ref, p };
}

function rule(action: ProductAction, p: ProductRow) {
  const r = canApplyProductAction(action, p);
  if (!r.ok) throw new AppError("INVALID_TRANSITION", r.message, { rule: r.code });
}

function history(tx: Transaction, parent: DocumentReference, entry: { action: string; actor: Actor; fromStatus?: string | null; toStatus?: string | null; note?: string | null }) {
  const ref = parent.collection(COLLECTIONS.productHistory).doc();
  tx.create(ref, { id: ref.id, action: entry.action, actor: entry.actor, fromStatus: entry.fromStatus ?? null, toStatus: entry.toStatus ?? null, note: entry.note ?? null, at: FieldValue.serverTimestamp() });
}

async function dealerUidOf(tx: Transaction, dealerId: string): Promise<string | null> {
  const snap = await tx.get(dealers().doc(dealerId));
  return ((snap.data() as DealerProfile | undefined)?.uid as string | null | undefined) ?? null;
}

function derived(p: Pick<ProductRow, "approvalStatus" | "publicationStatus" | "availability">) {
  return { isPublic: isProductPublic(p) };
}

/* ------------------------------ dealer: listings ---------------------------- */

/** Create or update the caller's own listing. New listings start as DRAFT. */
export async function saveDealerProduct(ctx: CommandContext, input: z.output<typeof saveDealerProductSchema>) {
  const { did, profile } = await activeDealerOf(ctx);
  const actor = actorOf(ctx);
  // Every photo must live in this dealer's own folder for this listing (object path or provider URL).
  const folder = `dealers/${did}/products/${input.productId}/`;
  const inFolder = (ref: string) => {
    if (ref.startsWith(folder)) return true;
    if (!ref.startsWith("https://")) return false;
    const base = ref.split("?")[0] ?? "";
    let decoded = base;
    try {
      decoded = decodeURIComponent(base); // Firebase download URLs encode "/" in the object path as %2F.
    } catch {
      return false;
    }
    return decoded.includes(`/${folder}`);
  };
  if (input.images.some((path) => !inFolder(path))) {
    throw new AppError("VALIDATION_FAILED", "Images must be uploaded to this listing's own folder.", { fieldErrors: { images: ["validation.invalidOption"] } });
  }

  const ref = products().doc(input.productId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const fields = {
      dealerName: profile.businessName,
      title: input.title,
      brand: input.brand,
      model: input.model,
      category: input.category,
      condition: input.condition,
      shortDescription: input.shortDescription,
      description: input.description,
      specifications: input.specifications,
      pricePaise: input.pricePaise,
      originalPricePaise: input.originalPricePaise,
      discountPercent: productDiscountPercent(input.pricePaise, input.originalPricePaise),
      priceNegotiable: input.priceNegotiable,
      offerDescription: input.offerDescription,
      images: input.images,
      primaryImage: input.images[0] ?? null,
      quantity: input.quantity,
      warranty: { available: input.warranty.available, durationMonths: input.warranty.available ? input.warranty.durationMonths : null, description: input.warranty.available ? input.warranty.description : null },
      returnPolicy: input.returnPolicy,
    };

    if (!snap.exists) {
      const state = { approvalStatus: "DRAFT" as const, publicationStatus: "unpublished" as const, availability: input.availability };
      tx.create(ref, {
        id: ref.id,
        dealerId: did,
        slug: productSlug(input.title, ref.id),
        ...fields,
        ...state,
        ...derived(state),
        submittedAt: null,
        approvedAt: null,
        approvedBy: null,
        publishedAt: null,
        soldAt: null,
        reviewNote: null,
        reapproval: false,
        viewCount: 0,
        whatsappClickCount: 0,
        callClickCount: 0,
        enquiryCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });
      history(tx, ref, { action: "created", actor, toStatus: "DRAFT" });
      writeAudit(tx, { action: "dealerProduct.create", actor, targetType: "dealerProduct", targetId: ref.id, summary: `${input.title} · draft`, after: { pricePaise: input.pricePaise }, requestId: ctx.requestId });
      return { productId: ref.id, approvalStatus: "DRAFT", reapprovalRequired: false };
    }

    const p = snap.data() as ProductRow;
    if (p.dealerId !== did) throw notFound("Listing");
    rule("edit", p);

    const changed = changedReapprovalFields(p as unknown as Record<string, unknown>, fields);
    const needsReapproval = p.approvalStatus === "APPROVED" && changed.length > 0;
    const state = needsReapproval
      ? { approvalStatus: "PENDING_APPROVAL" as const, publicationStatus: "unpublished" as const, availability: input.availability }
      : { approvalStatus: p.approvalStatus, publicationStatus: p.publicationStatus, availability: input.availability };

    tx.update(ref, {
      ...fields,
      ...state,
      ...derived(state),
      ...(needsReapproval ? { reapproval: true, submittedAt: FieldValue.serverTimestamp(), reviewNote: null } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    if (needsReapproval) {
      history(tx, ref, { action: "resubmitted_for_reapproval", actor, fromStatus: "APPROVED", toStatus: "PENDING_APPROVAL", note: changed.join(", ") });
      notifyInApp(tx, { recipientRole: "admin", title: `Listing changed, needs re-approval`, body: `${profile.businessName} · ${input.title}`, link: `/admin/laptops/${ref.id}` });
    } else {
      history(tx, ref, { action: "edited", actor, note: changed.length ? changed.join(", ") : null });
    }
    writeAudit(tx, { action: "dealerProduct.update", actor, targetType: "dealerProduct", targetId: ref.id, summary: `${input.title}${needsReapproval ? " · re-approval required" : ""}`, before: { approvalStatus: p.approvalStatus, pricePaise: p.pricePaise }, after: { approvalStatus: state.approvalStatus, pricePaise: input.pricePaise, changed }, requestId: ctx.requestId });
    return { productId: ref.id, approvalStatus: state.approvalStatus, reapprovalRequired: needsReapproval };
  });
}

/** Send a draft / rejected / changes-requested listing to the admin review queue. */
export async function submitDealerProduct(ctx: CommandContext, input: z.output<typeof dealerProductRefSchema>) {
  const { profile } = await activeDealerOf(ctx);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, p } = await loadForCaller(tx, ctx, input.productId, false);
    rule("submit", p);
    if (!p.images?.length) throw new AppError("BUSINESS_RULE", "Add at least one photo before submitting.", { rule: "IMAGES_REQUIRED", fieldErrors: { images: ["validation.imageRequired"] } });
    const state = { approvalStatus: "PENDING_APPROVAL" as const, publicationStatus: "unpublished" as const, availability: p.availability };
    tx.update(ref, { ...state, ...derived(state), submittedAt: FieldValue.serverTimestamp(), reviewNote: null, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    history(tx, ref, { action: "submitted", actor, fromStatus: p.approvalStatus, toStatus: "PENDING_APPROVAL" });
    notifyInApp(tx, { recipientRole: "admin", title: "Laptop listing awaiting approval", body: `${profile.businessName} · ${p.title}`, link: `/admin/laptops/${p.id}` });
    writeAudit(tx, { action: "dealerProduct.submit", actor, targetType: "dealerProduct", targetId: p.id, summary: p.title, before: { approvalStatus: p.approvalStatus }, after: { approvalStatus: "PENDING_APPROVAL" }, requestId: ctx.requestId });
    return { productId: p.id, approvalStatus: "PENDING_APPROVAL" };
  });
}

/** Copy a listing into a new DRAFT (e.g. to relist a sold model). Photos are copied into the new listing's folder. */
export async function duplicateDealerProduct(ctx: CommandContext, input: z.output<typeof duplicateDealerProductSchema>) {
  const { did } = await activeDealerOf(ctx);
  const actor = actorOf(ctx);
  const src = await products().doc(input.productId).get();
  const p = src.data() as ProductRow | undefined;
  if (!p || p.dealerId !== did) throw notFound("Listing");

  // Photos are shared media URLs/paths owned by the same dealer, so the copy reuses them.
  const images = [...(p.images ?? [])];

  const ref = products().doc(input.newProductId);
  return db().runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) throw new AppError("CONFLICT", "Please try again.");
    const title = p.title.length <= 112 ? `${p.title} (copy)` : p.title;
    const state = { approvalStatus: "DRAFT" as const, publicationStatus: "unpublished" as const, availability: "available" as const };
    tx.create(ref, {
      ...p,
      id: ref.id,
      slug: productSlug(title, ref.id),
      title,
      images,
      primaryImage: images[0] ?? null,
      ...state,
      ...derived(state),
      submittedAt: null,
      approvedAt: null,
      approvedBy: null,
      publishedAt: null,
      soldAt: null,
      reviewNote: null,
      reapproval: false,
      viewCount: 0,
      whatsappClickCount: 0,
      callClickCount: 0,
      enquiryCount: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });
    history(tx, ref, { action: "duplicated", actor, toStatus: "DRAFT", note: p.id });
    writeAudit(tx, { action: "dealerProduct.duplicate", actor, targetType: "dealerProduct", targetId: ref.id, summary: `Copy of ${p.id}`, requestId: ctx.requestId });
    return { productId: ref.id, copiedImages: images.length, totalImages: p.images?.length ?? 0 };
  });
}

/* -------------------------- dealer or admin: status ------------------------- */

/** Mark available / sold / temporarily unavailable. Sold is final; history and enquiries are kept. */
export async function setDealerProductAvailability(ctx: CommandContext, input: z.output<typeof dealerProductAvailabilitySchema>) {
  if (ctx.caller?.role === "dealer") await activeDealerOf(ctx);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, p } = await loadForCaller(tx, ctx, input.productId, true);
    rule("availability", p);
    if (p.availability === input.availability) return { productId: p.id, availability: p.availability };
    const state = { approvalStatus: p.approvalStatus, publicationStatus: p.publicationStatus, availability: input.availability };
    tx.update(ref, { availability: input.availability, ...derived(state), ...(input.availability === "sold" ? { soldAt: FieldValue.serverTimestamp() } : {}), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    history(tx, ref, { action: `availability_${input.availability}`, actor, fromStatus: p.availability, toStatus: input.availability });
    writeAudit(tx, { action: "dealerProduct.availability", actor, targetType: "dealerProduct", targetId: p.id, summary: `${p.title} → ${input.availability}`, before: { availability: p.availability }, after: { availability: input.availability }, requestId: ctx.requestId });
    return { productId: p.id, availability: input.availability };
  });
}

export async function archiveDealerProduct(ctx: CommandContext, input: z.output<typeof archiveDealerProductSchema>) {
  if (ctx.caller?.role === "dealer") await activeDealerOf(ctx);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, p } = await loadForCaller(tx, ctx, input.productId, true);
    rule("archive", p);
    const dealerUid = actor.role !== "dealer" ? await dealerUidOf(tx, p.dealerId) : null;
    const state = { approvalStatus: "ARCHIVED" as const, publicationStatus: "unpublished" as const, availability: p.availability };
    tx.update(ref, { ...state, ...derived(state), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    history(tx, ref, { action: "archived", actor, fromStatus: p.approvalStatus, toStatus: "ARCHIVED", note: input.reason });
    if (dealerUid) {
      notifyInApp(tx, { recipientUid: dealerUid, title: "Listing archived by admin", body: `${p.title}${input.reason ? ` · ${input.reason}` : ""}`, link: `/dealer/laptops/${p.id}` });
    }
    writeAudit(tx, { action: "dealerProduct.archive", actor, targetType: "dealerProduct", targetId: p.id, summary: p.title, before: { approvalStatus: p.approvalStatus }, after: { approvalStatus: "ARCHIVED" }, reason: input.reason, requestId: ctx.requestId });
    return { productId: p.id, approvalStatus: "ARCHIVED" };
  });
}

/**
 * Admin delete for a listing added by mistake. Soft delete: hidden everywhere (admin, dealer and the
 * public site) but the document, its history and enquiries stay for the audit trail. Sold
 * listings can't be deleted — their sale must stay on record (archive them instead).
 */
export async function deleteDealerProduct(ctx: CommandContext, input: z.output<typeof deleteDealerProductSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin" && !(c.role === "staff" && c.permissions.includes("dealers.manage"))) throw forbidden();
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, p } = await loadForCaller(tx, ctx, input.productId, true);
    if ((p as ProductRow & { deleted?: boolean }).deleted) throw new AppError("NOT_FOUND", "This listing was already deleted.");
    if (p.availability === "sold" || p.soldAt) throw new AppError("BUSINESS_RULE", "Sold laptops can't be deleted because the sale must stay on record. Archive it instead.", { rule: "SOLD_NOT_DELETABLE", expose: true });
    const state = { approvalStatus: "ARCHIVED" as const, publicationStatus: "unpublished" as const, availability: p.availability };
    tx.update(ref, { ...state, ...derived(state), deleted: true, deletedAt: FieldValue.serverTimestamp(), deletedBy: actor, deleteReason: input.reason, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    history(tx, ref, { action: "deleted", actor, fromStatus: p.approvalStatus, toStatus: "ARCHIVED", note: input.reason });
    writeAudit(tx, { action: "dealerProduct.delete", actor, targetType: "dealerProduct", targetId: p.id, summary: `Deleted listing: ${p.title}`, before: { approvalStatus: p.approvalStatus, publicationStatus: p.publicationStatus }, after: { deleted: true }, reason: input.reason, requestId: ctx.requestId });
    return { productId: p.id, deleted: true };
  });
}

/* ------------------------------- admin: review ------------------------------ */

/** Approve (optionally publishing), reject or request changes. Requires dealers.manage; dealers can never call it. */
export async function reviewDealerProduct(ctx: CommandContext, input: z.output<typeof reviewDealerProductSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, p } = await loadForCaller(tx, ctx, input.productId, true);
    rule("review", p);
    const dealerUid = await dealerUidOf(tx, p.dealerId);
    const to: ProductApprovalStatus = input.action === "approve" ? "APPROVED" : input.action === "reject" ? "REJECTED" : "CHANGES_REQUESTED";
    const publish = input.action === "approve" && input.publish;
    const state = { approvalStatus: to, publicationStatus: publish ? ("published" as const) : ("unpublished" as const), availability: p.availability };
    tx.update(ref, {
      ...state,
      ...derived(state),
      reviewNote: input.action === "approve" ? null : input.reason,
      reapproval: false,
      ...(input.action === "approve" ? { approvedAt: FieldValue.serverTimestamp(), approvedBy: actor.uid } : {}),
      ...(publish ? { publishedAt: FieldValue.serverTimestamp() } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    history(tx, ref, { action: input.action === "approve" ? (publish ? "approved_published" : "approved") : input.action === "reject" ? "rejected" : "changes_requested", actor, fromStatus: p.approvalStatus, toStatus: to, note: input.reason });
    if (dealerUid) {
      const title = input.action === "approve" ? (publish ? "Listing approved and live" : "Listing approved") : input.action === "reject" ? "Listing rejected" : "Changes requested on your listing";
      notifyInApp(tx, { recipientUid: dealerUid, title, body: `${p.title}${input.reason ? ` · ${input.reason}` : ""}`, link: `/dealer/laptops/${p.id}` });
    }
    writeAudit(tx, { action: `dealerProduct.${input.action}`, actor, targetType: "dealerProduct", targetId: p.id, summary: `${p.dealerName} · ${p.title} → ${to}`, before: { approvalStatus: p.approvalStatus }, after: { approvalStatus: to, publicationStatus: state.publicationStatus }, reason: input.reason, requestId: ctx.requestId });
    return { productId: p.id, approvalStatus: to, publicationStatus: state.publicationStatus };
  });
}

export async function setDealerProductPublication(ctx: CommandContext, input: z.output<typeof dealerProductPublicationSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, p } = await loadForCaller(tx, ctx, input.productId, true);
    rule(input.publish ? "publish" : "unpublish", p);
    const dealerUid = await dealerUidOf(tx, p.dealerId);
    const to = input.publish ? ("published" as const) : ("unpublished" as const);
    const state = { approvalStatus: p.approvalStatus, publicationStatus: to, availability: p.availability };
    tx.update(ref, { publicationStatus: to, ...derived(state), ...(input.publish ? { publishedAt: FieldValue.serverTimestamp() } : {}), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    history(tx, ref, { action: input.publish ? "published" : "unpublished", actor, fromStatus: p.publicationStatus, toStatus: to, note: input.reason });
    if (dealerUid) notifyInApp(tx, { recipientUid: dealerUid, title: input.publish ? "Listing published" : "Listing unpublished by admin", body: `${p.title}${input.reason ? ` · ${input.reason}` : ""}`, link: `/dealer/laptops/${p.id}` });
    writeAudit(tx, { action: input.publish ? "dealerProduct.publish" : "dealerProduct.unpublish", actor, targetType: "dealerProduct", targetId: p.id, summary: p.title, reason: input.reason, requestId: ctx.requestId });
    return { productId: p.id, publicationStatus: to };
  });
}

/* ------------------------------ public catalogue ---------------------------- */

function toPublic(p: ProductRow, dealer: { businessName: string; city: string; phone: string } | null): PublicProduct {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    brand: p.brand,
    model: p.model,
    category: p.category,
    condition: p.condition,
    shortDescription: p.shortDescription,
    description: p.description,
    specifications: p.specifications,
    pricePaise: p.pricePaise,
    originalPricePaise: p.originalPricePaise,
    discountPercent: productDiscountPercent(p.pricePaise, p.originalPricePaise),
    priceNegotiable: p.priceNegotiable,
    offerDescription: p.offerDescription,
    images: p.images ?? [],
    availability: p.availability,
    warranty: p.warranty,
    returnPolicy: p.returnPolicy,
    publishedAtMs: (p.publishedAt as Timestamp | null)?.toMillis?.() ?? null,
    dealer: { id: p.dealerId, businessName: dealer?.businessName ?? p.dealerName, city: dealer?.city ?? "", phone: dealer?.phone ?? "" },
  };
}

async function dealerCards(ids: string[]): Promise<Map<string, { businessName: string; city: string; phone: string; active: boolean }>> {
  const unique = [...new Set(ids)];
  const out = new Map<string, { businessName: string; city: string; phone: string; active: boolean }>();
  for (let i = 0; i < unique.length; i += 100) {
    const refs = unique.slice(i, i + 100).map((id) => dealers().doc(id));
    if (!refs.length) continue;
    for (const snap of await db().getAll(...refs)) {
      const d = snap.data() as DealerProfile | undefined;
      if (d) out.set(snap.id, { businessName: d.businessName, city: d.city, phone: d.phone, active: d.status === "active" });
    }
  }
  return out;
}

/** Every listing that is approved, published and available, newest first, with suspended dealers excluded. */
export async function loadPublicProductSnapshot(): Promise<PublicProduct[]> {
  const snap = await products().where("isPublic", "==", true).orderBy("publishedAt", "desc").limit(PUBLIC_SNAPSHOT_LIMIT).get();
  const rows = snap.docs.map((d) => d.data() as ProductRow);
  const cards = await dealerCards(rows.map((r) => r.dealerId));
  return rows.filter((r) => cards.get(r.dealerId)?.active).map((r) => toPublic(r, cards.get(r.dealerId) ?? null));
}

export async function listPublicProducts(_ctx: CommandContext, input: z.output<typeof listPublicProductsSchema>): Promise<PublicProductPage> {
  return filterPublicProducts(await loadPublicProductSnapshot(), input);
}

/**
 * A single listing by slug. Approved + published listings are returned even when sold or
 * temporarily unavailable, so shared links show an honest status instead of a 404.
 */
export async function getPublicProduct(_ctx: CommandContext | null, input: z.output<typeof productSlugSchema>): Promise<{ product: PublicProduct; related: PublicProduct[] } | null> {
  const snap = await products().where("slug", "==", input.slug).limit(1).get();
  const p = snap.docs[0]?.data() as ProductRow | undefined;
  if (!p || p.approvalStatus !== "APPROVED" || p.publicationStatus !== "published") return null;
  const cards = await dealerCards([p.dealerId]);
  const dealer = cards.get(p.dealerId);
  if (!dealer?.active) return null;
  const relatedSnap = await products().where("isPublic", "==", true).where("category", "==", p.category).orderBy("publishedAt", "desc").limit(9).get();
  const relatedRows = relatedSnap.docs.map((d) => d.data() as ProductRow).filter((r) => r.id !== p.id);
  const relatedCards = await dealerCards(relatedRows.map((r) => r.dealerId));
  const related = relatedRows.filter((r) => relatedCards.get(r.dealerId)?.active).slice(0, 4).map((r) => toPublic(r, relatedCards.get(r.dealerId) ?? null));
  return { product: toPublic(p, dealer), related };
}

/* ------------------------------ analytics events ---------------------------- */

const COUNTER: Record<ProductEventType, "viewCount" | "whatsappClickCount" | "callClickCount"> = {
  view: "viewCount",
  whatsapp_click: "whatsappClickCount",
  call_click: "callClickCount",
};

/**
 * Record a view / WhatsApp click / call click. Counted at most once per visitor, product, event
 * type and India calendar day, so refreshes do not inflate numbers. A click is only a click —
 * it is never reported as a completed conversation.
 */
export async function recordProductEvent(ctx: CommandContext, input: z.output<typeof recordProductEventSchema>) {
  await enforceRateLimit("product-event:ip", ctx.ip ?? "unknown", 300, 3600);
  const day = istDayKey(ctx.now);
  const ref = products().doc(input.productId);
  const evRef = db().collection(COLLECTIONS.productEvents).doc(deterministicId("pev", input.productId, input.type, input.visitorId, day));
  return db().runTransaction(async (tx) => {
    const [pSnap, evSnap] = await Promise.all([tx.get(ref), tx.get(evRef)]);
    const p = pSnap.data() as ProductRow | undefined;
    if (!p || p.approvalStatus !== "APPROVED" || p.publicationStatus !== "published") return { counted: false };
    if (evSnap.exists) return { counted: false };
    tx.create(evRef, { id: evRef.id, productId: p.id, dealerId: p.dealerId, eventType: input.type, day, visitorHash: sha256(input.visitorId).slice(0, 16), deduplicationKey: evRef.id, timestamp: FieldValue.serverTimestamp() });
    tx.update(ref, { [COUNTER[input.type]]: FieldValue.increment(1) });
    return { counted: true };
  });
}

/* ------------------------------ customer enquiries -------------------------- */

/**
 * A customer's interest note about a public listing. Creates ONLY a productEnquiries record for
 * the listing's dealer — never a booking, order, reservation, payment or repair job.
 */
export async function submitProductEnquiry(ctx: CommandContext, input: z.output<typeof submitProductEnquirySchema>) {
  if (input.website) return { received: true }; // honeypot filled: silently drop bot traffic
  await enforceRateLimit("product-enquiry:ip", ctx.ip ?? "unknown", 6, 3600);
  await enforceRateLimit("product-enquiry:phone", `${input.customerPhone}|${input.productId}`, 3, 86_400);

  const ref = enquiries().doc(deterministicId("penq", input.customerPhone, input.clientRequestId));
  const pRef = products().doc(input.productId);
  return db().runTransaction(async (tx) => {
    const [pSnap, existing] = await Promise.all([tx.get(pRef), tx.get(ref)]);
    if (existing.exists) return { received: true, enquiryId: ref.id };
    const p = pSnap.data() as ProductRow | undefined;
    if (!p || !p.isPublic) throw new AppError("BUSINESS_RULE", "This laptop is no longer available for enquiries.", { rule: "PRODUCT_NOT_AVAILABLE" });
    const dealerUid = await dealerUidOf(tx, p.dealerId);
    const doc: Omit<ProductEnquiryDoc, "createdAt" | "updatedAt"> & Record<string, unknown> = {
      id: ref.id,
      productId: p.id,
      productTitle: p.title,
      dealerId: p.dealerId,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      message: input.message,
      preferredContactMethod: input.preferredContactMethod,
      status: "NEW",
      followUpAt: null,
      lastNote: null,
    };
    tx.create(ref, { ...doc, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    const h = ref.collection(COLLECTIONS.enquiryHistory).doc();
    tx.create(h, { id: h.id, action: "received", actor: actorOf(ctx), fromStatus: null, toStatus: "NEW", note: null, at: FieldValue.serverTimestamp() });
    tx.update(pRef, { enquiryCount: FieldValue.increment(1) });
    if (dealerUid) notifyInApp(tx, { recipientUid: dealerUid, title: `New enquiry from ${input.customerName}`, body: `${p.title} · ${input.message.slice(0, 120)}`, link: `/dealer/enquiries/${ref.id}` });
    return { received: true, enquiryId: ref.id };
  });
}

/** Dealer (own enquiries) or staff with dealers.manage: status, internal note, follow-up date. */
export async function updateProductEnquiry(ctx: CommandContext, input: z.output<typeof updateProductEnquirySchema>) {
  const c = ctx.caller!;
  if (c.role === "dealer") await activeDealerOf(ctx);
  else if (!isStaffManager(c)) throw forbidden();
  const actor = actorOf(ctx);
  const ref = enquiries().doc(input.enquiryId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const e = snap.data() as ProductEnquiryDoc | undefined;
    if (!e || (c.role === "dealer" && e.dealerId !== c.dealerId)) throw notFound("Enquiry");
    const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    if (input.status) {
      assertRule(canTransitionEnquiry(e.status, input.status));
      patch.status = input.status;
    }
    if (input.note) patch.lastNote = input.note;
    if (input.followUpDate !== undefined) patch.followUpAt = input.followUpDate ? Timestamp.fromDate(new Date(`${input.followUpDate}T10:00:00+05:30`)) : null;
    tx.update(ref, patch);
    const h = ref.collection(COLLECTIONS.enquiryHistory).doc();
    tx.create(h, {
      id: h.id,
      action: input.status ? "status_changed" : input.note ? "note_added" : "follow_up_set",
      actor,
      fromStatus: input.status ? e.status : null,
      toStatus: input.status ?? null,
      note: [input.note, input.followUpDate ? `Follow-up: ${input.followUpDate}` : input.followUpDate === null ? "Follow-up cleared" : null].filter(Boolean).join(" · ") || null,
      at: FieldValue.serverTimestamp(),
    });
    writeAudit(tx, { action: "productEnquiry.update", actor, targetType: "productEnquiry", targetId: e.id, summary: `${e.productTitle}${input.status ? ` → ${input.status}` : ""}`, before: { status: e.status }, after: { status: input.status ?? e.status }, requestId: ctx.requestId });
    return { enquiryId: e.id, status: input.status ?? e.status };
  });
}
