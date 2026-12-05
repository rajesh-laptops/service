/**
 * Dealer laptop sales (Module A) — pure rules shared by the server and the UI.
 * This module never creates orders, reservations or payments.
 */
import type { ProductApprovalStatus, ProductAvailability, ProductBrand, ProductCategory, ProductCondition, ProductEnquiryStatus, ProductPublicationStatus } from "@lsc/constants";
import type { PublicProduct } from "@lsc/shared-types";

type Result = { ok: true } | { ok: false; code: string; message: string };
const ok: Result = { ok: true };
const fail = (code: string, message: string): Result => ({ ok: false, code, message });

/** Whole-percent discount, only when the original price is genuinely higher. Never rounds up. */
export function productDiscountPercent(pricePaise: number, originalPricePaise: number | null | undefined): number | null {
  if (!originalPricePaise || originalPricePaise <= pricePaise || pricePaise <= 0) return null;
  const pct = Math.floor(((originalPricePaise - pricePaise) * 100) / originalPricePaise);
  return pct >= 1 ? pct : null;
}

export interface ProductState {
  approvalStatus: ProductApprovalStatus;
  publicationStatus: ProductPublicationStatus;
  availability: ProductAvailability;
}

/** The single definition of "visible in the public catalogue as available". */
export function isProductPublic(p: ProductState): boolean {
  return p.approvalStatus === "APPROVED" && p.publicationStatus === "published" && p.availability === "available";
}

export type ProductAction = "edit" | "submit" | "review" | "publish" | "unpublish" | "availability" | "archive";

const EDITABLE: readonly ProductApprovalStatus[] = ["DRAFT", "PENDING_APPROVAL", "CHANGES_REQUESTED", "REJECTED", "APPROVED"];
const SUBMITTABLE: readonly ProductApprovalStatus[] = ["DRAFT", "CHANGES_REQUESTED", "REJECTED"];

/** Server-enforced state machine for listing actions (who may act is checked separately). */
export function canApplyProductAction(action: ProductAction, p: ProductState): Result {
  if (p.approvalStatus === "ARCHIVED") return fail("PRODUCT_ARCHIVED", "This listing is archived.");
  switch (action) {
    case "edit":
      if (p.availability === "sold") return fail("PRODUCT_SOLD", "Sold listings cannot be edited. Duplicate it as a new draft instead.");
      return EDITABLE.includes(p.approvalStatus) ? ok : fail("INVALID_PRODUCT_TRANSITION", "This listing cannot be edited now.");
    case "submit":
      if (p.availability === "sold") return fail("PRODUCT_SOLD", "Sold listings cannot be submitted.");
      return SUBMITTABLE.includes(p.approvalStatus) ? ok : fail("INVALID_PRODUCT_TRANSITION", "Only drafts, rejected listings or listings with requested changes can be submitted.");
    case "review":
      return p.approvalStatus === "PENDING_APPROVAL" ? ok : fail("INVALID_PRODUCT_TRANSITION", "Only listings awaiting approval can be reviewed.");
    case "publish":
      if (p.approvalStatus !== "APPROVED") return fail("NOT_APPROVED", "Only approved listings can be published.");
      if (p.availability === "sold") return fail("PRODUCT_SOLD", "Sold listings cannot be published.");
      return p.publicationStatus === "published" ? fail("INVALID_PRODUCT_TRANSITION", "Already published.") : ok;
    case "unpublish":
      return p.publicationStatus === "published" ? ok : fail("INVALID_PRODUCT_TRANSITION", "This listing is not published.");
    case "availability":
      return p.availability === "sold" ? fail("PRODUCT_SOLD", "A sold listing stays sold; its history is preserved.") : ok;
    case "archive":
      return ok;
  }
}

/**
 * Controlled re-approval policy: changing anything a customer relies on (identity, specs,
 * description, images, price, discount, offer, warranty) sends an approved listing back to review.
 * Only stock quantity and the "price negotiable" flag can change without review.
 */
export const REAPPROVAL_FIELDS = [
  "title",
  "brand",
  "model",
  "category",
  "condition",
  "shortDescription",
  "description",
  "specifications",
  "pricePaise",
  "originalPricePaise",
  "offerDescription",
  "images",
  "warranty",
  "returnPolicy",
] as const;

const stable = (v: unknown): string => JSON.stringify(v, (_k, val: unknown) => (val && typeof val === "object" && !Array.isArray(val) ? Object.fromEntries(Object.entries(val as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : val ?? null));

export function changedReapprovalFields(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return REAPPROVAL_FIELDS.filter((f) => stable(before[f]) !== stable(after[f]));
}

export const ENQUIRY_TRANSITIONS: Record<ProductEnquiryStatus, readonly ProductEnquiryStatus[]> = {
  NEW: ["CONTACTED", "INTERESTED", "NOT_INTERESTED", "CLOSED"],
  CONTACTED: ["INTERESTED", "CONVERTED", "NOT_INTERESTED", "CLOSED"],
  INTERESTED: ["CONTACTED", "CONVERTED", "NOT_INTERESTED", "CLOSED"],
  CONVERTED: ["CLOSED"],
  NOT_INTERESTED: ["CONTACTED", "CLOSED"],
  CLOSED: ["CONTACTED"],
};

export function canTransitionEnquiry(from: ProductEnquiryStatus, to: ProductEnquiryStatus): Result {
  if (from === to) return fail("INVALID_ENQUIRY_TRANSITION", "The enquiry already has this status.");
  return ENQUIRY_TRANSITIONS[from].includes(to) ? ok : fail("INVALID_ENQUIRY_TRANSITION", `An enquiry cannot move from ${from} to ${to}.`);
}

/** URL slug: ASCII words from the title plus a stable id fragment (unique, and never a reserved segment). */
export function productSlug(title: string, productId: string): string {
  const words = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return `${words || "laptop"}-${productId.slice(0, 8).toLowerCase()}`;
}

/** Calendar day in India, used to deduplicate analytics events (one per visitor per product per day). */
export function istDayKey(at: Date): string {
  return new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/* ------------------------------ public catalogue ---------------------------- */

/** Parsed catalogue filters (see listPublicProductsSchema). */
export interface PublicProductFilter {
  q: string | null;
  category: ProductCategory | null;
  brand: ProductBrand | null;
  condition: ProductCondition | null;
  minRamGb: number | null;
  minStorageGb: number | null;
  processor: string | null;
  minPricePaise: number | null;
  maxPricePaise: number | null;
  sort: "latest" | "price_asc" | "price_desc" | "relevant";
  page: number;
  pageSize: number;
}

export interface PublicProductPage {
  items: PublicProduct[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

/** Pure filter/sort/paginate over a public snapshot (also used by the SSR catalogue with a short cache). */
export function filterPublicProducts(all: readonly PublicProduct[], f: PublicProductFilter): PublicProductPage {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const proc = f.processor?.toLowerCase() ?? null;
  const haystack = (p: PublicProduct) =>
    [p.title, p.brand, p.model, p.shortDescription, p.specifications.processorBrand, p.specifications.processorModel, p.specifications.processorGeneration, p.specifications.graphics].filter(Boolean).join(" ").toLowerCase();
  const score = (p: PublicProduct) => {
    const h = haystack(p);
    const title = p.title.toLowerCase();
    return words.reduce((s, w) => s + (title.includes(w) ? 3 : 0) + (h.includes(w) ? 1 : 0), 0);
  };

  let list = all.filter((p) => {
    if (f.category && p.category !== f.category) return false;
    if (f.brand && p.brand !== f.brand) return false;
    if (f.condition && p.condition !== f.condition) return false;
    if (f.minRamGb && (p.specifications.ramGb ?? 0) < f.minRamGb) return false;
    if (f.minStorageGb && (p.specifications.storageGb ?? 0) < f.minStorageGb) return false;
    if (proc && !`${p.specifications.processorBrand ?? ""} ${p.specifications.processorModel ?? ""} ${p.specifications.processorGeneration ?? ""}`.toLowerCase().includes(proc)) return false;
    if (f.minPricePaise !== null && p.pricePaise < f.minPricePaise) return false;
    if (f.maxPricePaise !== null && p.pricePaise > f.maxPricePaise) return false;
    if (words.length) {
      const h = haystack(p);
      if (!words.every((w) => h.includes(w))) return false;
    }
    return true;
  });

  const latest = (a: PublicProduct, b: PublicProduct) => (b.publishedAtMs ?? 0) - (a.publishedAtMs ?? 0);
  if (f.sort === "price_asc") list = [...list].sort((a, b) => a.pricePaise - b.pricePaise || latest(a, b));
  else if (f.sort === "price_desc") list = [...list].sort((a, b) => b.pricePaise - a.pricePaise || latest(a, b));
  else if (f.sort === "relevant" && words.length) list = [...list].sort((a, b) => score(b) - score(a) || latest(a, b));
  else list = [...list].sort(latest);

  const total = list.length;
  const pageCount = Math.max(1, Math.ceil(total / f.pageSize));
  const page = Math.min(f.page, pageCount);
  return { items: list.slice((page - 1) * f.pageSize, page * f.pageSize), total, page, pageSize: f.pageSize, pageCount };
}

