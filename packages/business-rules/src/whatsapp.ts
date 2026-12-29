import type { ServiceStatus } from "@lsc/constants";

/**
 * WhatsApp Click-to-Chat (https://wa.me). No WhatsApp Business API, no Meta tokens, no webhooks:
 * the app builds a prefilled message link, WhatsApp opens on the owner's phone or computer, and
 * the owner reviews the message and presses Send. Nothing here sends a message by itself.
 */

export const WA_TEMPLATE_KEYS = ["received", "order_balance", "estimate", "ready", "payment", "delivered", "thank_you"] as const;
export type WaTemplateKey = (typeof WA_TEMPLATE_KEYS)[number];

/** Official Google review link for Rajesh Laptop Repairs. */
export const GOOGLE_REVIEW_URL = "https://g.page/r/CXcojrqoYpdZEAE/review";
/** The shop's official WhatsApp number (messages go out from whichever account is logged in on the device). */
export const SHOP_WHATSAPP_NUMBER = "+91 91824 57516";

/** Placeholders the owner can use in a template. */
export const WA_PLACEHOLDERS = [
  "customerName", "repairId", "laptop", "problem", "estimate", "paidAmount", "balance", "status", "shopName", "shopPhone", "shopAddress", "trackingLink", "reviewLink",
  // "Order Received – Payment Balance": plain amounts (no ₹ sign) from the actual payment records.
  "orderId", "orderDetails", "totalAmount", "advanceAmount", "balanceAmount", "deliveryLine",
] as const;
/** The message format the owner asked for uses {{snake_case}} names; they map to these placeholders. */
export const WA_PLACEHOLDER_ALIASES: Record<string, WaPlaceholder> = {
  customer_name: "customerName",
  order_id: "orderId",
  order_details: "orderDetails",
  total_amount: "totalAmount",
  advance_amount: "advanceAmount",
  balance_amount: "balanceAmount",
  delivery_line: "deliveryLine",
  repair_id: "repairId",
};
export type WaPlaceholder = (typeof WA_PLACEHOLDERS)[number];
export type WaVariables = Record<WaPlaceholder, string>;

export const WA_SIGNATURE = "Regards,\n*{shopName}*\n📞 {shopPhone}\n📍 {shopAddress}";
/** Review request — used only once the repair is finished (payment, delivery, thank-you). */
const REVIEW = "We hope you are happy with our service! Your feedback helps our business grow. Please share your valuable Google review:\n{reviewLink}";

export const DEFAULT_WA_TEMPLATES: Record<WaTemplateKey, string> = {
  // Owner's wording (25 Dec 2026): service charges notice + approval note in every "received" message.
  received: `Dear {customerName},\n\nThank you for choosing *{shopName}*. We have successfully received your laptop for service.\n\n*Repair Details*\n• Repair ID: {repairId}\n• Laptop: {laptop}\n• Problem: {problem}\n• Estimated Amount: {estimate}\n• Status: Received\n\n*Service Charges*\n• Basic Inspection & Estimation: ₹1,500\n• Detailed Diagnosis: ₹300 (if repair is declined).\n\n*Note:* Customer approval is mandatory before proceeding with any repair or chargeable service.\n\n*Track Your Repair:*\n{trackingLink}\n\n${WA_SIGNATURE}\n⭐ Share your feedback: {reviewLink}`,
  order_balance: "Hello {{customer_name}},\n\nYour order has been successfully received!\n\nOrder ID: {{order_id}}\nOrder Details: {{order_details}}\nTotal Amount: ₹{{total_amount}}\nAdvance Paid: ₹{{advance_amount}}\nRemaining Balance: ₹{{balance_amount}}{{delivery_line}}\n\nThank you for choosing Rajesh Laptop Repairs!",
  estimate: `Dear {customerName},\n\nThe repair estimate for your laptop is ready.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Work required:* {problem}\n*Estimated amount:* {estimate}\n\nPlease reply *YES* to approve so we can start the repair, or call us for any questions.\nView details: {trackingLink}\n\n${WA_SIGNATURE}`,
  ready: `Dear {customerName},\n\nYour laptop is *ready to collect*.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Amount payable:* {balance}\n\nShop timings: 10:00 AM – 10:00 PM. Please mention your Repair ID at the counter.\n\n${WA_SIGNATURE}`,
  payment: `Dear {customerName},\n\nWe have received your payment. Thank you!\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Amount paid:* {paidAmount}\n*Balance:* {balance}\n\n${REVIEW}\n\n${WA_SIGNATURE}`,
  delivered: `Dear {customerName},\n\nYour laptop has been delivered successfully. Thank you for trusting *{shopName}*!\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n\nIf you face any issue, simply reply to this chat or call us.\n\n${REVIEW}\n\n${WA_SIGNATURE}`,
  thank_you: `Dear {customerName},\n\nThank you for choosing *{shopName}* for your laptop service (Repair ID {repairId}). It was a pleasure serving you.\n\n${REVIEW}\n\nThank you for choosing Rajesh Laptop Repairs!\n\n${WA_SIGNATURE}`,
};

/**
 * The service charges note, shown at the top of a message when "Add service charges note" is on,
 * so the customer always sees the prices before approving any work.
 */
export const SERVICE_CHARGES_NOTE =
  "*Laptop Service Charges*\n\n• Basic Inspection & Estimation: ₹1,500 (without repair approval).\n• Detailed Diagnosis: ₹300 (if the customer declines repair after diagnosis).\n\n*Customer approval is mandatory before proceeding with any service.*";
/** Messages that carry the service charges note unless it's switched off. */
export const WA_SERVICE_NOTE_DEFAULT: readonly WaTemplateKey[] = ["received", "estimate"];
const NOTE_HEAD = "*Laptop Service Charges*";

/** True when the message starts with the service charges note. */
export function hasServiceNote(text: string): boolean {
  return text.trimStart().startsWith(NOTE_HEAD);
}

/** The message without a leading service charges note. */
export function stripServiceNote(text: string): string {
  const t = text.trimStart();
  if (!t.startsWith(NOTE_HEAD)) return text;
  const end = t.indexOf("*Customer approval is mandatory before proceeding with any service.*");
  if (end < 0) return text;
  return t.slice(end + "*Customer approval is mandatory before proceeding with any service.*".length).replace(/^\s+/, "");
}

/** Adds the service charges note at the top (once), or removes it. */
export function withServiceNote(text: string, on: boolean): string {
  const body = stripServiceNote(text);
  return on ? `${SERVICE_CHARGES_NOTE}\n\n${body}` : body;
}

/**
 * Earlier built-in wordings. When the owner's saved copy is exactly one of these (the editor saves
 * every template together, so an untouched old default can end up saved), the current default is
 * used instead. A template the owner actually changed is always kept.
 */
const OLD_SIGNATURES = ["Regards,\n*{shopName}*\n📞 {shopPhone}\n📍 {shopAddress}", "{shopName}\n📞 {shopPhone}\n📍 {shopAddress}"];
export const OUTDATED_WA_TEMPLATES: Partial<Record<WaTemplateKey, readonly string[]>> = {
  received: OLD_SIGNATURES.flatMap((sig) => [
    `Dear {customerName},\n\nThank you for choosing *{shopName}*. We have received your laptop for service.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Problem:* {problem}\n*Estimated amount:* {estimate}\n*Status:* {status}\n\nTrack your repair anytime: {trackingLink}\n\n${sig}`,
    `Hello {customerName},\n\nWe have received your laptop at {shopName}. Thank you for choosing us.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Problem:* {problem}\n*Estimated amount:* {estimate}\n*Status:* {status}\n\nTrack your repair: {trackingLink}\n\n${sig}`,
    // 26 Dec: the service charges note was part of the message (now the "Add service charges note" option).
    `*Laptop Service Charges*\n\n• Basic Inspection & Estimation: ₹1,500 (without repair approval).\n• Detailed Diagnosis: ₹300 (if the customer declines repair after diagnosis).\n\n*Customer approval is mandatory before proceeding with any service.*\n\nDear {customerName},\n\nThank you for choosing *{shopName}*. We have successfully received your laptop for service.\n\n*Repair Details*\n• Repair ID: {repairId}\n• Laptop: {laptop}\n• Problem: {problem}\n• Estimated Amount: {estimate}\n• Status: Received\n\n*Service Charges*\n• Basic Inspection & Estimation: ₹1,500\n• Detailed Diagnosis: ₹300 (if repair is declined).\n\n*Note:* Customer approval is mandatory before proceeding with any repair or chargeable service.\n\n*Track Your Repair:*\n{trackingLink}\n\n${sig}\n⭐ Share your feedback: {reviewLink}`,
  ]),
};

const normTpl = (t: string) => t.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();

/** The owner's saved template for `key`, or the current default if nothing (or an old default) is saved. */
export function effectiveWaTemplate(key: WaTemplateKey, saved: string | null | undefined): string {
  const t = saved?.trim();
  if (!t) return DEFAULT_WA_TEMPLATES[key];
  const n = normTpl(t);
  return (OUTDATED_WA_TEMPLATES[key] ?? []).some((old) => normTpl(old) === n) ? DEFAULT_WA_TEMPLATES[key] : saved!;
}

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
  orderId: "—",
  orderDetails: "Laptop service",
  totalAmount: "0",
  advanceAmount: "0",
  balanceAmount: "0",
  deliveryLine: "",
};

/** Fill `{placeholder}` tokens. Unknown tokens stay as typed so the owner can see the mistake in the preview. */
export function renderWaTemplate(template: string, vars: Partial<WaVariables>): string {
  // Accepts {name} and {{name}}; {{snake_case}} names from the order template map to their placeholder.
  return template.replace(/\{\{\s*(\w+)\s*\}\}|\{(\w+)\}/g, (match, double: string | undefined, single: string | undefined) => {
    const raw = (double ?? single)!;
    const key = WA_PLACEHOLDER_ALIASES[raw] ?? raw;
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

/** Human-readable Indian mobile (`+91 98765 43210`), or null when invalid. */
export function formatIndianMobile(input: string | null | undefined): string | null {
  const digits = normalizeWaPhone(input);
  if (!digits) return null;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** Verified phone dialer link (`tel:+919876543210`), or null when the number is not a valid Indian mobile. */
export function buildTelLink(phone: string | null | undefined): string | null {
  const digits = normalizeWaPhone(phone);
  return digits ? `tel:+91${digits}` : null;
}

/** Official shop WhatsApp Business number from configured business settings, falling back to SHOP_WHATSAPP_NUMBER. */
export function resolveBusinessWhatsAppNumber(profile?: { whatsappNumber?: string | null; phone?: string | null } | null): string {
  return formatIndianMobile(profile?.whatsappNumber) ?? formatIndianMobile(profile?.phone) ?? SHOP_WHATSAPP_NUMBER;
}

/** `https://wa.me/91XXXXXXXXXX?text=…`, or null when the number is not a valid Indian mobile. */
export function buildWhatsAppLink(phone: string | null | undefined, message: string): string | null {
  const digits = normalizeWaPhone(phone);
  if (!digits) return null;
  const text = message.trim();
  return `https://wa.me/91${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Android package of the WhatsApp Business app. */
export const WHATSAPP_BUSINESS_ANDROID_PACKAGE = "com.whatsapp.w4b";

/**
 * Android only: opens the chat in the **WhatsApp Business** app specifically (never personal
 * WhatsApp), with the message filled in. If WhatsApp Business isn't installed, Android's browser
 * falls back to the normal wa.me link. Null when the number is not a valid Indian mobile.
 */
export function buildWhatsAppBusinessAndroidLink(phone: string | null | undefined, message: string): string | null {
  const digits = normalizeWaPhone(phone);
  const fallback = buildWhatsAppLink(phone, message);
  if (!digits || !fallback) return null;
  const text = message.trim();
  return `intent://send/?phone=91${digits}${text ? `&text=${encodeURIComponent(text)}` : ""}#Intent;scheme=whatsapp;package=${WHATSAPP_BUSINESS_ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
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
  DIAGNOSIS_COMPLETED: "received",
  ESTIMATE_PREPARED: "estimate",
  AWAITING_CUSTOMER_APPROVAL: "estimate",
  APPROVED: "order_balance",
  REPAIR_PENDING: "order_balance",
  REPAIR_IN_PROGRESS: "order_balance",
  PARTS_REQUIRED: "order_balance",
  PARTS_ORDERED: "order_balance",
  PARTS_RECEIVED: "order_balance",
  QUALITY_TESTING: "order_balance",
  TESTING_FAILED: "order_balance",
  REPAIR_COMPLETED: "ready",
  TESTING_PASSED: "ready",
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

/** Plain rupee amount for the order message ("₹" is in the template), e.g. 150000 paise → "1,500". */
export function formatAmountPlain(paise: number): string {
  const rupees = Math.max(0, Math.round(paise)) / 100;
  return rupees.toLocaleString("en-IN", { minimumFractionDigits: rupees % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

/** Amounts for "Order Received – Payment Balance", always taken fresh from the payment records. */
export interface OrderBalance {
  /** Where the numbers came from: the linked invoice(s), the repair's own payments, or only an estimate. */
  source: "invoice" | "repair" | "estimate" | "none";
  totalPaise: number;
  receivedPaise: number;
  balancePaise: number;
  /** ISO date (YYYY-MM-DD) or null. */
  expectedDelivery: string | null;
  checkedAtMs: number;
}

/** Placeholders for the order template. Returns null when there is no amount yet (nothing should be sent). */
export function orderBalanceVariables(b: OrderBalance | null, formatDate: (iso: string) => string): Partial<WaVariables> | null {
  if (!b || b.source === "none" || b.totalPaise <= 0) return null;
  return {
    totalAmount: formatAmountPlain(b.totalPaise),
    advanceAmount: formatAmountPlain(b.receivedPaise),
    balanceAmount: formatAmountPlain(Math.max(0, b.totalPaise - b.receivedPaise)),
    deliveryLine: b.expectedDelivery ? `\nExpected Delivery: ${formatDate(b.expectedDelivery)}` : "",
  };
}

/** Templates whose amounts must come from the payment records at the moment of sending. */
export const WA_MONEY_TEMPLATES: readonly WaTemplateKey[] = ["order_balance", "ready", "payment"];

/** {paidAmount} and {balance} from fresh payment records (for "ready" and "payment"). */
export function moneyVariables(b: OrderBalance | null): Partial<WaVariables> | null {
  if (!b) return null;
  const bal = Math.max(0, b.totalPaise - b.receivedPaise);
  return { paidAmount: formatRupees(b.receivedPaise), balance: b.totalPaise > 0 ? (bal > 0 ? formatRupees(bal) : "Nil (fully paid)") : "—" };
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
