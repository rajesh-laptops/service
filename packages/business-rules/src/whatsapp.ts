import type { ServiceStatus } from "@lsc/constants";

/**
 * WhatsApp Click-to-Chat (https://wa.me). No WhatsApp Business API, no Meta tokens, no webhooks:
 * the app builds a prefilled message link, WhatsApp opens on the owner's phone or computer, and
 * the owner reviews the message and presses Send. Nothing here sends a message by itself.
 */

export const WA_TEMPLATE_KEYS = ["received", "diagnosis", "estimate", "repairing", "repaired", "ready", "payment", "delivered", "thank_you"] as const;
export type WaTemplateKey = (typeof WA_TEMPLATE_KEYS)[number];

/** Official Google review link for Rajesh Laptop Repairs. */
export const GOOGLE_REVIEW_URL = "https://g.page/r/CXcojrqoYpdZEAE/review";
/** The shop's official WhatsApp number (messages go out from whichever account is logged in on the device). */
export const SHOP_WHATSAPP_NUMBER = "+91 91824 57516";

/** Placeholders the owner can use in a template. */
export const WA_PLACEHOLDERS = ["customerName", "repairId", "laptop", "problem", "estimate", "paidAmount", "balance", "status", "shopName", "shopPhone", "shopAddress", "trackingLink", "reviewLink"] as const;
export type WaPlaceholder = (typeof WA_PLACEHOLDERS)[number];
export type WaVariables = Record<WaPlaceholder, string>;

const SIGNATURE = "Regards,\n*{shopName}*\n📞 {shopPhone}\n📍 {shopAddress}";
/** Review request — used only once the repair is finished (payment, delivery, thank-you). */
const REVIEW = "We hope you are happy with our service! Your feedback helps our business grow. Please share your valuable Google review:\n{reviewLink}";

export const DEFAULT_WA_TEMPLATES: Record<WaTemplateKey, string> = {
  received: `Dear {customerName},\n\nThank you for choosing *{shopName}*. We have received your laptop for service.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Problem:* {problem}\n*Estimated amount:* {estimate}\n*Status:* {status}\n\nTrack your repair anytime: {trackingLink}\n\n${SIGNATURE}`,
  diagnosis: `Dear {customerName},\n\nOur technician has completed the diagnosis of your laptop.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Findings:* {problem}\n*Estimated amount:* {estimate}\n\nWe will share the estimate for your approval shortly.\n\n${SIGNATURE}`,
  estimate: `Dear {customerName},\n\nThe repair estimate for your laptop is ready.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Work required:* {problem}\n*Estimated amount:* {estimate}\n\nPlease reply *YES* to approve so we can start the repair, or call us for any questions.\nView details: {trackingLink}\n\n${SIGNATURE}`,
  repairing: `Dear {customerName},\n\nThank you for your approval. Repair work on your laptop is now in progress.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Status:* {status}\n\nWe will update you as soon as it is completed.\n\n${SIGNATURE}`,
  repaired: `Dear {customerName},\n\nGood news! Your laptop has been repaired successfully and has passed our quality checks.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Amount:* {estimate}\n\nWe will inform you once it is ready for collection.\n\n${SIGNATURE}`,
  ready: `Dear {customerName},\n\nYour laptop is *ready to collect*.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Amount payable:* {balance}\n\nShop timings: 10:00 AM – 10:00 PM. Please mention your Repair ID at the counter.\n\n${SIGNATURE}`,
  payment: `Dear {customerName},\n\nWe have received your payment. Thank you!\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Amount paid:* {paidAmount}\n*Balance:* {balance}\n\n${REVIEW}\n\n${SIGNATURE}`,
  delivered: `Dear {customerName},\n\nYour laptop has been delivered successfully. Thank you for trusting *{shopName}*!\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n\nIf you face any issue, simply reply to this chat or call us.\n\n${REVIEW}\n\n${SIGNATURE}`,
  thank_you: `Dear {customerName},\n\nThank you for choosing *{shopName}* for your laptop service (Repair ID {repairId}). It was a pleasure serving you.\n\n${REVIEW}\n\nThank you for choosing Rajesh Laptop Repairs!\n\n${SIGNATURE}`,
};

/** Templates that ask for a Google review (not every update — only once the job is finished). */
export const WA_REVIEW_TEMPLATES: readonly WaTemplateKey[] = ["payment", "delivered", "thank_you"];

export const WA_TEMPLATE_MAX = 1500;

/** Shown instead of an empty value, so a message never reads "undefined" or has a blank field. */
export const WA_FALLBACKS: WaVariables = {
  customerName: "Customer",
  repairId: "—",
  laptop: "your laptop",
  problem: "To be checked",
  estimate: "To be confirmed",
  paidAmount: "₹0",
  balance: "To be confirmed",
  status: "In progress",
  shopName: "Rajesh Laptop Repairs",
  shopPhone: SHOP_WHATSAPP_NUMBER,
  shopAddress: "Karimnagar",
  trackingLink: "https://laptoprefix.in/track",
  reviewLink: GOOGLE_REVIEW_URL,
};

/** Fill `{placeholder}` tokens. Unknown tokens stay as typed so the owner can see the mistake in the preview. */
export function renderWaTemplate(template: string, vars: Partial<WaVariables>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = (vars as Record<string, string | undefined | null>)[key];
    if (typeof value === "string" && value.trim() && value !== "undefined" && value !== "null") return value;
    const fallback = (WA_FALLBACKS as Record<string, string>)[key];
    return fallback ?? match;
  });
}

/** 10-digit Indian mobile (6–9 start) from any common way of writing it, or null. */
export function normalizeWaPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** `https://wa.me/91XXXXXXXXXX?text=…`, or null when the number is not a valid Indian mobile. */
export function buildWhatsAppLink(phone: string | null | undefined, message: string): string | null {
  const digits = normalizeWaPhone(phone);
  if (!digits) return null;
  const text = message.trim();
  return `https://wa.me/91${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/* ------------------------- simple stages for the owner ------------------------ */

/** Dashboard buckets. */
export const REPAIR_BUCKETS = ["received", "in_progress", "repaired", "ready", "delivered", "cancelled"] as const;
export type RepairBucket = (typeof REPAIR_BUCKETS)[number];

const BUCKET_OF: Record<ServiceStatus, RepairBucket> = {
  SERVICE_CREATED: "received",
  LAPTOP_RECEIVED: "received",
  INTAKE_COMPLETED: "received",
  ASSIGNED_TO_TECHNICIAN: "received",
  REOPENED: "received",
  DIAGNOSIS_PENDING: "in_progress",
  DIAGNOSIS_IN_PROGRESS: "in_progress",
  DIAGNOSIS_COMPLETED: "in_progress",
  ESTIMATE_PREPARED: "in_progress",
  AWAITING_CUSTOMER_APPROVAL: "in_progress",
  APPROVED: "in_progress",
  REPAIR_PENDING: "in_progress",
  REPAIR_IN_PROGRESS: "in_progress",
  PARTS_REQUIRED: "in_progress",
  PARTS_ORDERED: "in_progress",
  PARTS_RECEIVED: "in_progress",
  QUALITY_TESTING: "in_progress",
  TESTING_FAILED: "in_progress",
  ON_HOLD: "in_progress",
  REPAIR_COMPLETED: "repaired",
  TESTING_PASSED: "repaired",
  READY_FOR_COLLECTION: "ready",
  PAYMENT_PENDING: "ready",
  PARTIALLY_PAID: "ready",
  PAID: "ready",
  DELIVERED: "delivered",
  WARRANTY_ACTIVE: "delivered",
  CLOSED: "delivered",
  REJECTED: "cancelled",
  CANCELLED: "cancelled",
};

export function repairBucketOf(status: ServiceStatus): RepairBucket {
  return BUCKET_OF[status] ?? "in_progress";
}

/** The workflow stages the owner moves a repair through, in order. */
export const REPAIR_STAGES = ["received", "diagnosis", "estimate", "approval", "repair", "repaired", "quality_check", "ready", "payment", "delivered"] as const;
export type RepairStage = (typeof REPAIR_STAGES)[number];

export const STAGE_STATUS: Record<RepairStage, ServiceStatus> = {
  received: "LAPTOP_RECEIVED",
  diagnosis: "DIAGNOSIS_IN_PROGRESS",
  estimate: "ESTIMATE_PREPARED",
  approval: "APPROVED",
  repair: "REPAIR_IN_PROGRESS",
  repaired: "REPAIR_COMPLETED",
  quality_check: "QUALITY_TESTING",
  ready: "READY_FOR_COLLECTION",
  payment: "PAYMENT_PENDING",
  delivered: "DELIVERED",
};

const STAGE_OF: Partial<Record<ServiceStatus, RepairStage>> = {
  SERVICE_CREATED: "received",
  LAPTOP_RECEIVED: "received",
  INTAKE_COMPLETED: "received",
  ASSIGNED_TO_TECHNICIAN: "received",
  REOPENED: "received",
  DIAGNOSIS_PENDING: "diagnosis",
  DIAGNOSIS_IN_PROGRESS: "diagnosis",
  DIAGNOSIS_COMPLETED: "diagnosis",
  ESTIMATE_PREPARED: "estimate",
  AWAITING_CUSTOMER_APPROVAL: "estimate",
  APPROVED: "approval",
  REPAIR_PENDING: "repair",
  REPAIR_IN_PROGRESS: "repair",
  PARTS_REQUIRED: "repair",
  PARTS_ORDERED: "repair",
  PARTS_RECEIVED: "repair",
  REPAIR_COMPLETED: "repaired",
  QUALITY_TESTING: "quality_check",
  TESTING_FAILED: "quality_check",
  TESTING_PASSED: "quality_check",
  READY_FOR_COLLECTION: "ready",
  PAYMENT_PENDING: "payment",
  PARTIALLY_PAID: "payment",
  PAID: "payment",
  DELIVERED: "delivered",
  WARRANTY_ACTIVE: "delivered",
  CLOSED: "delivered",
};

/** Current workflow stage, or null for cancelled / rejected / on-hold repairs. */
export function repairStageOf(status: ServiceStatus): RepairStage | null {
  return STAGE_OF[status] ?? null;
}

/** Customer-friendly status text used in messages. */
export const STATUS_TEXT: Record<RepairBucket, string> = {
  received: "Received",
  in_progress: "In progress",
  repaired: "Repaired",
  ready: "Ready to collect",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export function customerStatusText(status: ServiceStatus): string {
  const s = CUSTOMER_STATUS_OF[status] ?? "received";
  if (s === "on_hold") return "On hold";
  if (s === "cancelled") return "Cancelled";
  return CUSTOMER_STATUS_LABEL[s];
}

const TEMPLATE_OF: Partial<Record<ServiceStatus, WaTemplateKey>> = {
  DIAGNOSIS_PENDING: "received",
  DIAGNOSIS_IN_PROGRESS: "received",
  DIAGNOSIS_COMPLETED: "diagnosis",
  ESTIMATE_PREPARED: "estimate",
  AWAITING_CUSTOMER_APPROVAL: "estimate",
  APPROVED: "repairing",
  REPAIR_PENDING: "repairing",
  REPAIR_IN_PROGRESS: "repairing",
  PARTS_REQUIRED: "repairing",
  PARTS_ORDERED: "repairing",
  PARTS_RECEIVED: "repairing",
  QUALITY_TESTING: "repairing",
  TESTING_FAILED: "repairing",
  REPAIR_COMPLETED: "repaired",
  TESTING_PASSED: "repaired",
  READY_FOR_COLLECTION: "ready",
  PAYMENT_PENDING: "ready",
  PARTIALLY_PAID: "payment",
  PAID: "payment",
  DELIVERED: "delivered",
  WARRANTY_ACTIVE: "thank_you",
  CLOSED: "thank_you",
};

/** Which template fits the repair's current status. */
export function templateForStatus(status: ServiceStatus): WaTemplateKey {
  return TEMPLATE_OF[status] ?? "received";
}

/** Desktop: open WhatsApp Web directly (the browser must be logged in to the shop's WhatsApp). */
export function buildWhatsAppWebLink(phone: string | null | undefined, message: string): string | null {
  const digits = normalizeWaPhone(phone);
  if (!digits) return null;
  const text = message.trim();
  return `https://web.whatsapp.com/send?phone=91${digits}${text ? `&text=${encodeURIComponent(text)}` : ""}`;
}

/** ₹ amount for messages, e.g. 150000 paise → "₹1,500". */
export function formatRupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise) || paise <= 0) return "To be confirmed";
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", { maximumFractionDigits: rupees % 1 ? 2 : 0 })}`;
}

/* ---------------------------- offers & promotions ----------------------------- */

export const OFFER_PLACEHOLDERS = ["offerTitle", "discount", "description", "services", "price", "validity", "terms", "shopName", "shopPhone", "shopAddress", "mapLink", "imageLink"] as const;
export type OfferVariables = Record<(typeof OFFER_PLACEHOLDERS)[number], string>;

export const DEFAULT_OFFER_TEMPLATE =
  "🎉 *{offerTitle}*\n\n{discount}\n{price}\n\n{description}\n\n*Valid on:* {services}\n*Offer valid:* {validity}\n\n{imageLink}\n\n*Terms:* {terms}\n\nVisit us or reply to this message to book.\n\n*{shopName}*\n📞 {shopPhone}\n📍 {shopAddress}\n🗺️ {mapLink}";

export interface OfferLike {
  title: string;
  description?: string | null;
  discountType: "percent" | "fixed" | "none";
  discountPercent?: number | null;
  discountAmountPaise?: number | null;
  originalPricePaise?: number | null;
  offerPricePaise?: number | null;
  startsOn: string;
  endsOn: string;
  appliesTo?: readonly string[] | null;
  imageUrl?: string | null;
  terms?: string | null;
  active: boolean;
  deleted?: boolean;
}

export type OfferStatus = "active" | "scheduled" | "expired" | "inactive";

/** Status on a given IST date key (YYYY-MM-DD). */
export function offerStatus(o: Pick<OfferLike, "active" | "startsOn" | "endsOn">, todayKey: string): OfferStatus {
  if (!o.active) return "inactive";
  if (todayKey < o.startsOn) return "scheduled";
  if (todayKey > o.endsOn) return "expired";
  return "active";
}

const fmtDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

export function offerDiscountText(o: OfferLike): string {
  if (o.discountType === "percent" && o.discountPercent) return `*${o.discountPercent}% OFF*`;
  if (o.discountType === "fixed" && o.discountAmountPaise) return `*Flat ${formatRupees(o.discountAmountPaise)} OFF*`;
  return "";
}

export function offerVariables(o: OfferLike, shop: { shopName: string; shopPhone: string; shopAddress: string; mapLink?: string | null }): OfferVariables {
  const price =
    o.offerPricePaise && o.originalPricePaise
      ? `Now ${formatRupees(o.offerPricePaise)} (was ~${formatRupees(o.originalPricePaise)}~)`
      : o.offerPricePaise
        ? `Offer price: ${formatRupees(o.offerPricePaise)}`
        : "";
  return {
    offerTitle: o.title,
    discount: offerDiscountText(o),
    description: o.description?.trim() ?? "",
    services: o.appliesTo?.length ? o.appliesTo.join(", ") : "All laptop services",
    price,
    validity: o.startsOn === o.endsOn ? fmtDate(o.startsOn) : `${fmtDate(o.startsOn)} – ${fmtDate(o.endsOn)}`,
    terms: o.terms?.trim() || "Subject to availability.",
    shopName: shop.shopName,
    shopPhone: shop.shopPhone,
    shopAddress: shop.shopAddress,
    mapLink: shop.mapLink ?? "",
    imageLink: o.imageUrl ? `📷 ${o.imageUrl}` : "",
  };
}

/**
 * Offer message: placeholders filled, and lines that end up empty (no price, no image, no map link)
 * removed so the message never shows blank labels.
 */
export function renderOfferMessage(template: string, vars: OfferVariables): string {
  const filled = template.replace(/\{(\w+)\}/g, (m, k: string) => ((vars as Record<string, string>)[k] ?? m));
  return filled
    .split("\n")
    .filter((line) => !/^\s*(🗺️|📷|🔗[^:]*:|✅)?\s*$/.test(line) || line === "")
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* --------------------------- laptops for sale promo ---------------------------- */

export const LAPTOP_PROMO_PLACEHOLDERS = ["laptopTitle", "specs", "condition", "price", "warranty", "link", "imageLink", "shopName", "shopPhone", "shopAddress", "mapLink"] as const;
export type LaptopPromoVariables = Record<(typeof LAPTOP_PROMO_PLACEHOLDERS)[number], string>;

export const DEFAULT_LAPTOP_PROMO_TEMPLATE =
  "💻 *{laptopTitle}* — now available!\n\n{specs}\n*Condition:* {condition}\n{price}\n{warranty}\n\n📷 {imageLink}\n🔗 Full details & photos: {link}\n\nReply to this message or call us to reserve it.\n\n*{shopName}*\n📞 {shopPhone}\n📍 {shopAddress}\n🗺️ {mapLink}";

const CONDITION_TEXT: Record<string, string> = {
  brand_new: "Brand new",
  like_new: "Like new",
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  refurbished: "Refurbished",
};

export interface LaptopForPromo {
  title: string;
  slug: string;
  condition: string;
  pricePaise: number;
  originalPricePaise?: number | null;
  priceNegotiable?: boolean;
  images?: readonly string[];
  specifications?: {
    processorBrand?: string | null;
    processorModel?: string | null;
    processorGeneration?: string | null;
    ramGb?: number | null;
    storageType?: string | null;
    storageGb?: number | null;
    displaySizeInches?: number | null;
    graphics?: string | null;
    operatingSystem?: string | null;
  };
  warranty?: { available: boolean; durationMonths: number | null; description: string | null } | null;
}

export function laptopPromoVariables(p: LaptopForPromo, shop: { shopName: string; shopPhone: string; shopAddress: string; mapLink?: string | null; siteUrl: string }): LaptopPromoVariables {
  const s = p.specifications ?? {};
  const cpu = [s.processorBrand, s.processorModel, s.processorGeneration].filter(Boolean).join(" ");
  const storage = s.storageGb ? `${s.storageGb >= 1000 ? `${s.storageGb / 1000}TB` : `${s.storageGb}GB`}${s.storageType ? ` ${s.storageType.toUpperCase()}` : ""}` : "";
  const specs = [cpu && `⚙️ ${cpu}`, s.ramGb && `🧠 ${s.ramGb}GB RAM`, storage && `💾 ${storage}`, s.displaySizeInches && `🖥️ ${s.displaySizeInches}" display`, s.graphics && `🎮 ${s.graphics}`, s.operatingSystem && `🪟 ${s.operatingSystem}`].filter(Boolean).join("\n");
  const price =
    p.originalPricePaise && p.originalPricePaise > p.pricePaise
      ? `*Price:* ${formatRupees(p.pricePaise)} (was ~${formatRupees(p.originalPricePaise)}~)${p.priceNegotiable ? " · negotiable" : ""}`
      : `*Price:* ${formatRupees(p.pricePaise)}${p.priceNegotiable ? " · negotiable" : ""}`;
  const w = p.warranty;
  const warranty = w?.available ? `✅ *Warranty:* ${w.durationMonths ? `${w.durationMonths} month${w.durationMonths > 1 ? "s" : ""}` : (w.description ?? "Included")}` : "";
  const base = shop.siteUrl.replace(/\/+$/, "");
  const img = p.images?.find((u) => /^https:\/\//.test(u)) ?? "";
  return {
    laptopTitle: p.title,
    specs,
    condition: CONDITION_TEXT[p.condition] ?? p.condition,
    price,
    warranty,
    link: `${base}/laptops/${p.slug}`,
    imageLink: img,
    shopName: shop.shopName,
    shopPhone: shop.shopPhone,
    shopAddress: shop.shopAddress,
    mapLink: shop.mapLink ?? "",
  };
}

/** Fills a promotion template and drops lines left empty (no warranty, image, map…). */
export function renderPromoMessage(template: string, vars: Record<string, string>): string {
  return renderOfferMessage(template, vars as OfferVariables);
}

/* ------------------- the four customer-facing repair statuses ------------------- */

/**
 * What customers see and what staff choose in "Update status". The detailed internal workflow
 * (diagnosis, parts, testing, payment …) still runs underneath and is kept in the history.
 */
export const CUSTOMER_STATUSES = ["received", "estimation", "repaired", "delivered"] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];
export const CUSTOMER_STATUS_LABEL: Record<CustomerStatus, string> = { received: "Received", estimation: "Estimation", repaired: "Repaired", delivered: "Delivered" };

/** The internal status each customer status moves a repair to. */
export const CUSTOMER_STATUS_TARGET: Record<CustomerStatus, ServiceStatus> = {
  received: "LAPTOP_RECEIVED",
  estimation: "ESTIMATE_PREPARED",
  repaired: "READY_FOR_COLLECTION",
  delivered: "DELIVERED",
};

const CUSTOMER_STATUS_OF: Record<ServiceStatus, CustomerStatus | "on_hold" | "cancelled"> = {
  SERVICE_CREATED: "received",
  LAPTOP_RECEIVED: "received",
  INTAKE_COMPLETED: "received",
  ASSIGNED_TO_TECHNICIAN: "received",
  DIAGNOSIS_PENDING: "received",
  DIAGNOSIS_IN_PROGRESS: "received",
  REOPENED: "received",
  DIAGNOSIS_COMPLETED: "estimation",
  ESTIMATE_PREPARED: "estimation",
  AWAITING_CUSTOMER_APPROVAL: "estimation",
  APPROVED: "estimation",
  REPAIR_PENDING: "estimation",
  REPAIR_IN_PROGRESS: "estimation",
  PARTS_REQUIRED: "estimation",
  PARTS_ORDERED: "estimation",
  PARTS_RECEIVED: "estimation",
  QUALITY_TESTING: "estimation",
  TESTING_FAILED: "estimation",
  REPAIR_COMPLETED: "repaired",
  TESTING_PASSED: "repaired",
  READY_FOR_COLLECTION: "repaired",
  PAYMENT_PENDING: "repaired",
  PARTIALLY_PAID: "repaired",
  PAID: "repaired",
  DELIVERED: "delivered",
  WARRANTY_ACTIVE: "delivered",
  CLOSED: "delivered",
  ON_HOLD: "on_hold",
  REJECTED: "cancelled",
  CANCELLED: "cancelled",
};

/** Maps any internal (including legacy) status to the customer-facing one. On hold keeps the step it paused at. */
export function customerStatusOf(status: ServiceStatus): CustomerStatus | "on_hold" | "cancelled" {
  return CUSTOMER_STATUS_OF[status] ?? "received";
}
/** The 1–4 step a repair is at (on hold: the step it was paused at; cancelled: null). */
export function customerStepOf(status: ServiceStatus, holdFrom?: ServiceStatus | null): CustomerStatus | null {
  const s = CUSTOMER_STATUS_OF[status];
  if (s === "on_hold") return holdFrom ? customerStepOf(holdFrom) : "received";
  if (s === "cancelled") return null;
  return s ?? "received";
}

/** WhatsApp template for each customer status. */
export const CUSTOMER_STATUS_TEMPLATE: Record<CustomerStatus, WaTemplateKey> = { received: "received", estimation: "estimate", repaired: "ready", delivered: "delivered" };
