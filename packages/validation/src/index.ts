/**
 * @lsc/validation — Zod schemas shared by browser forms and server command handlers.
 * Error messages are i18n KEYS (e.g. "validation.required") so every client can translate them.
 * Money crosses the API as integer paise.
 */
import { z } from "zod";
import {
  ACCOUNT_STATUSES,
  CUSTOM_LINK_ICONS,
  DEFAULT_PROFILE_THEME,
  MAX_CUSTOM_LINKS,
  normalizeSocial,
  parseUrl,
  PROFILE_ALIGNS,
  PROFILE_AVATAR_SHAPES,
  PROFILE_BACKGROUNDS,
  PROFILE_BUTTON_KEYS,
  PROFILE_BUTTON_SHAPES,
  PROFILE_BUTTON_STYLES,
  PROFILE_COVER_HEIGHTS,
  PROFILE_FONTS,
  PROFILE_SHADOWS,
  PROFILE_TEMPLATES,
  type ProfileButtonKey,
  type SocialKey,
  REFURBISHED_GRADES,
  REFURBISHED_STATUSES,
  DEALER_ORDER_KINDS,
  DEALER_ORDER_STATUSES,
  DEALER_PERMISSIONS,
  DEALER_TXN_TYPES,
  DEFAULT_CURRENCY,
  DEFAULT_DEALER_PERMISSIONS,
  DEFAULT_TIMEZONE,
  ESTIMATE_LINE_TYPES,
  EXPENSE_CATEGORIES,
  INVENTORY_CATEGORIES,
  INVENTORY_TXN_TYPES,
  INVITATION_ROLES,
  INVITATION_STATUSES,
  MEDIA_ITEM_TYPES,
  PAYMENT_METHODS,
  PERMISSIONS,
  PROBLEM_CATEGORIES,
  PROBLEM_KEYS,
  SERVICE_STATUSES,
  SERVICE_TYPES,
  STAFF_DESIGNATIONS,
  SUPPORTED_LOCALES,
  TIME_SLOTS,
  TIMELINE_VISIBILITY,
  CONTACT_METHODS,
  MAX_PRODUCT_IMAGES,
  PRODUCT_AVAILABILITY,
  PRODUCT_BRANDS,
  PRODUCT_CATEGORIES,
  PRODUCT_CONDITIONS,
  PRODUCT_ENQUIRY_STATUSES,
  PRODUCT_EVENT_TYPES,
  PRODUCT_STORAGE_TYPES,
  BLOG_CATEGORIES,
  BLOG_STATUSES,
  CUSTOMER_REVIEW_STATUSES,
  STAFF_TXN_TYPES,
} from "@lsc/constants";

export const V = {
  required: "validation.required",
  tooShort: "validation.tooShort",
  tooLong: "validation.tooLong",
  invalidEmail: "validation.invalidEmail",
  invalidPhone: "validation.invalidPhone",
  invalidPincode: "validation.invalidPincode",
  invalidGstin: "validation.invalidGstin",
  invalidNumericId: "validation.invalidNumericId",
  invalidApiVersion: "validation.invalidApiVersion",
  invalidTime: "validation.invalidTime",
  invalidDate: "validation.invalidDate",
  invalidOption: "validation.invalidOption",
  invalidTimeRange: "validation.invalidTimeRange",
  checkOutAfterCheckIn: "validation.checkOutAfterCheckIn",
  invalidAmount: "validation.invalidAmount",
  invalidQuantity: "validation.invalidQuantity",
  consentRequired: "validation.consentRequired",
  descriptionLength: "validation.descriptionLength",
  dateInPast: "validation.dateInPast",
  passwordWeak: "validation.passwordWeak",
  passwordMismatch: "validation.passwordMismatch",
  invalidMapEmbed: "validation.invalidMapEmbed",
  invalidPrefix: "validation.invalidPrefix",
  originalPriceNotHigher: "validation.originalPriceNotHigher",
  warrantyDurationRequired: "validation.warrantyDurationRequired",
  reasonRequired: "validation.reasonRequired",
  imageRequired: "validation.imageRequired",
  nothingToUpdate: "validation.nothingToUpdate",
} as const;
export type ValidationMessageKey = (typeof V)[keyof typeof V];

/* -------------------------------- primitives -------------------------------- */

export function normalizeIndianMobile(input: string): string {
  const digits = input.replace(/[^\d+]/g, "");
  return digits.replace(/^\+?91(?=\d{10}$)/, "").replace(/^0(?=\d{10}$)/, "");
}

/** Indian mobile numbers (10 digits, 6-9 prefix), normalized to E.164 +91XXXXXXXXXX. */
export const indianMobileSchema = z
  .string({ error: V.required })
  .trim()
  .min(1, V.required)
  .transform(normalizeIndianMobile)
  .refine((v) => /^[6-9]\d{9}$/.test(v), V.invalidPhone)
  .transform((v) => `+91${v}`);

export function isValidIndianMobile(input: string): boolean {
  return indianMobileSchema.safeParse(input).success;
}

/** E.164 for WhatsApp recipients (any country). */
export const e164Schema = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, V.invalidPhone);

export const requiredText = (min = 1, max = 120) =>
  z.string({ error: V.required }).trim().min(1, V.required).min(min, V.tooShort).max(max, V.tooLong);

export const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, V.tooLong)
    .optional()
    .transform((v) => (v ? v : undefined));

export const emailSchema = z
  .string({ error: V.required })
  .trim()
  .min(1, V.required)
  .transform((v) => v.toLowerCase())
  .pipe(z.email(V.invalidEmail));
export const optionalEmailSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || z.email().safeParse(v).success, V.invalidEmail)
  .transform((v) => (v === "" ? undefined : v.toLowerCase()))
  .optional();

export const pincodeSchema = z.string().trim().regex(/^[1-9]\d{5}$/, V.invalidPincode);
export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((v) => v === "" || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), V.invalidGstin)
  .transform((v) => (v === "" ? undefined : v))
  .optional();

export const localeSchema = z.enum(SUPPORTED_LOCALES, { error: V.invalidOption });
export const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, V.invalidTime);
/** A real calendar date as YYYY-MM-DD (rejects impossible dates such as 2026-02-31). */
export function isRealDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
export const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, V.invalidDate).refine(isRealDateKey, V.invalidDate);
export const idSchema = z.string().trim().min(1, V.required).max(128).regex(/^[A-Za-z0-9_-]+$/, V.invalidOption);
export const paiseSchema = z.number({ error: V.invalidAmount }).int(V.invalidAmount).min(0, V.invalidAmount).max(100_000_000_00, V.invalidAmount);
export const positivePaiseSchema = paiseSchema.refine((v) => v > 0, V.invalidAmount);
export const quantitySchema = z.number({ error: V.invalidQuantity }).int(V.invalidQuantity).min(1, V.invalidQuantity).max(100_000, V.invalidQuantity);
export const HTTPS_MEDIA_URL_RE =
  /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+(?::\d{2,5})?(?:\/[^\s<>"'`\\]*)?$/i;
export function isSafeMediaReference(value: string): boolean {
  if (/^[A-Za-z0-9/_.-]+$/.test(value) && !value.includes("..")) return true;
  if (!HTTPS_MEDIA_URL_RE.test(value)) return false;
  const slashIdx = value.indexOf("/", 8);
  const authority = slashIdx === -1 ? value.slice(8) : value.slice(8, slashIdx);
  return !authority.includes("@");
}
/** Object path inside a media reference: decodes Firebase download URLs ("/o/dealers%2F…") so folder checks work. */
export function mediaObjectPath(value: string): string {
  const base = value.split("?")[0] ?? "";
  try {
    const decoded = decodeURIComponent(base);
    const fb = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/(.+)$/.exec(decoded);
    return fb ? fb[1]! : decoded;
  } catch {
    return base;
  }
}
/** Media reference: either a legacy relative object path or a validated HTTPS URL from a configured media provider. */
export const storagePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine(isSafeMediaReference, V.invalidOption);
export const attachmentsSchema = z.array(storagePathSchema).max(12).default([]);
export const passwordSchema = z
  .string()
  .min(10, V.passwordWeak)
  .max(128, V.tooLong)
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), V.passwordWeak);
export const requestIdSchema = z.string().trim().min(8).max(80).regex(/^[A-Za-z0-9_-]+$/);

const problemDescription = z.string({ error: V.required }).trim().min(20, V.descriptionLength).max(1500, V.descriptionLength);

export const laptopSchema = z.object({
  brand: requiredText(1, 40),
  model: requiredText(1, 80),
  serialNumber: optionalText(60),
});

export const customerContactSchema = z.object({
  name: requiredText(2, 80),
  phone: indianMobileSchema,
  email: optionalEmailSchema,
  preferredLocale: localeSchema.default("en"),
  whatsappConsent: z.boolean().default(false),
});

/* --------------------------------- bookings --------------------------------- */

export const createBookingSchema = z.object({
  name: requiredText(2, 80),
  phone: indianMobileSchema,
  email: optionalEmailSchema, // optional: customers track repairs via their unique Repair ID without Gmail or OTP
  brand: requiredText(1, 40),
  model: requiredText(1, 80),
  serialNumber: optionalText(60),
  serviceType: z.enum(SERVICE_TYPES, { error: V.invalidOption }).default("drop_off"),
  problemCategory: z.enum(PROBLEM_CATEGORIES, { error: V.invalidOption }),
  description: problemDescription,
  preferredDate: dateKeySchema,
  preferredSlot: z.enum(TIME_SLOTS, { error: V.invalidOption }),
  preferredLocale: localeSchema,
  whatsappConsent: z.boolean(),
  termsAccepted: z.literal(true, { error: V.consentRequired }),
  notes: optionalText(500),
  images: z.array(storagePathSchema).max(6).default([]),
  clientRequestId: requestIdSchema,
});
export type CreateBookingInput = z.input<typeof createBookingSchema>;

export const bookingIdSchema = z.object({ bookingId: idSchema });
export const confirmBookingSchema = z.object({ bookingId: idSchema, note: optionalText(500) });
export const rescheduleBookingSchema = z.object({ bookingId: idSchema, preferredDate: dateKeySchema, preferredSlot: z.enum(TIME_SLOTS), reason: requiredText(3, 300) });
export const reasonedBookingSchema = z.object({ bookingId: idSchema, reason: requiredText(3, 300) });
export const updateBookingSchema = z.object({ bookingId: idSchema, assignedStaffId: idSchema.nullable().optional(), internalNote: optionalText(1000) });
export const convertBookingSchema = z.object({ bookingId: idSchema, assignedStaffId: idSchema.optional() });

/* ------------------------------ service intake ------------------------------ */

const condition = z.enum(["good", "minor_wear", "damaged", "not_working", "not_checked"], { error: V.invalidOption });

export const intakeChecklistSchema = z.object({
  deviceCondition: condition,
  screenCondition: condition,
  bodyCondition: condition,
  keyboardCondition: condition,
  powerCondition: z.enum(["powers_on", "no_power", "intermittent", "not_checked"], { error: V.invalidOption }),
  visibleDamage: optionalText(500),
  waterDamageIndicators: z.boolean().default(false),
  chargerReceived: z.boolean().default(false),
  bagReceived: z.boolean().default(false),
  otherAccessories: optionalText(300),
  customerReportedIssue: z.string().trim().max(1500, V.tooLong).default(""),
  photos: attachmentsSchema,
  customerAcknowledged: z.literal(true, { error: V.consentRequired }),
  receivedBy: optionalText(80),
});
export type IntakeChecklistInput = z.input<typeof intakeChecklistSchema>;

export const completeIntakeSchema = z.object({ serviceId: idSchema, intake: intakeChecklistSchema, serialNumber: optionalText(60) });

/** Selected problems from the problem list (multi-select). */
export const problemsSchema = z.array(z.enum(PROBLEM_KEYS, { error: V.invalidOption })).max(12).default([]);

/** Walk-in intake: every check is optional so the counter flow stays quick ("not checked" by default). */
export const walkInIntakeSchema = z.object({
  deviceCondition: condition.default("not_checked"),
  screenCondition: condition.default("not_checked"),
  bodyCondition: condition.default("not_checked"),
  keyboardCondition: condition.default("not_checked"),
  powerCondition: z.enum(["powers_on", "no_power", "intermittent", "not_checked"], { error: V.invalidOption }).default("not_checked"),
  visibleDamage: optionalText(500),
  waterDamageIndicators: z.boolean().default(false),
  chargerReceived: z.boolean().default(false),
  bagReceived: z.boolean().default(false),
  otherAccessories: optionalText(300),
  customerReportedIssue: optionalText(1500),
  photos: attachmentsSchema,
  customerAcknowledged: z.boolean().default(false),
  receivedBy: optionalText(80),
});

/** Statuses the owner can pick when registering (everything else is set from the repair screen). */
export const INITIAL_REPAIR_STAGES = ["received", "repaired", "ready", "delivered"] as const;

export const createWalkInServiceSchema = z.object({
  customer: customerContactSchema,
  laptop: laptopSchema,
  problemCategory: z.enum(PROBLEM_CATEGORIES, { error: V.invalidOption }).default("other"),
  /** Problems picked from the list (optional, multiple). */
  problems: problemsSchema,
  /** Optional: the problem in the customer's words (can be added later). */
  problemDescription: z.string().trim().max(1500, V.tooLong).default(""),
  /** Optional estimated repair amount (paise) quoted at the counter. */
  estimatedAmountPaise: paiseSchema.optional(),
  initialStage: z.enum(INITIAL_REPAIR_STAGES, { error: V.invalidOption }).default("received"),
  intake: walkInIntakeSchema.prefault({}),
  assignedTechnicianId: idSchema.optional(),
  clientRequestId: requestIdSchema,
});
export type CreateWalkInServiceInput = z.input<typeof createWalkInServiceSchema>;

export const assignTechnicianSchema = z.object({ serviceId: idSchema, technicianId: idSchema, note: optionalText(300) });
export const updateServiceStatusSchema = z.object({
  serviceId: idSchema,
  to: z.enum(SERVICE_STATUSES, { error: V.invalidOption }),
  note: optionalText(1000),
  visibility: z.enum(TIMELINE_VISIBILITY).default("customer"),
  overrideReason: optionalText(500),
});
/** "Update status" with the four customer-facing statuses. */
export const setCustomerStatusSchema = z.object({
  serviceId: idSchema,
  status: z.enum(["received", "estimation", "repaired", "delivered"], { error: V.invalidOption }),
  note: optionalText(500),
  /** Estimate amount to share with the customer (Estimation). */
  estimatedAmountPaise: z.number().int().min(0).max(100_000_000).optional(),
  /** Admin only: deliver with money still due. */
  overrideReason: optionalText(500),
});
export const timelineNoteSchema = z.object({
  serviceId: idSchema,
  note: requiredText(2, 1000),
  visibility: z.enum(TIMELINE_VISIBILITY),
  attachments: attachmentsSchema,
});
export const internalNoteSchema = z.object({ serviceId: idSchema, note: requiredText(2, 2000) });

export const diagnosisSchema = z.object({
  serviceId: idSchema,
  inspectionFindings: requiredText(5, 2000),
  rootCause: requiredText(3, 1000),
  recommendedRepair: requiredText(3, 1000),
  partsRequired: z.array(requiredText(1, 120)).max(20).default([]),
  estimatedLabourPaise: paiseSchema,
  estimatedHours: z.number().min(0).max(500),
  riskNotes: optionalText(1000),
  attachments: attachmentsSchema,
});
export type DiagnosisInput = z.input<typeof diagnosisSchema>;

export const estimateLineSchema = z.object({
  type: z.enum(ESTIMATE_LINE_TYPES),
  description: requiredText(2, 200),
  quantity: quantitySchema,
  unitPricePaise: paiseSchema,
  inventoryItemId: idSchema.optional(),
});
export const publishEstimateSchema = z.object({
  serviceId: idSchema,
  lines: z.array(estimateLineSchema).min(1, V.required).max(50),
  discountPaise: paiseSchema.default(0),
  validUntil: dateKeySchema,
  notes: optionalText(1000),
});
export type PublishEstimateInput = z.input<typeof publishEstimateSchema>;

export const estimateDecisionSchema = z.object({
  estimateId: idSchema,
  version: z.number().int().min(1),
  decision: z.enum(["approve", "reject"]),
  note: optionalText(500),
  /** Admin recording a decision given in person / by phone. */
  channel: z.enum(["portal", "in_person", "phone", "whatsapp"]).default("portal"),
});
/**
 * Repair ID used for customer tracking: sequential RLR-0001 (current format) or the earlier
 * RLR-XXXX-XXXX, plus IDs an authorised user set by hand (letters, digits, dashes).
 */
export const repairIdSchema = z
  .string({ error: V.required })
  .trim()
  .toUpperCase()
  .regex(/^(RLR-\d{4,7}|RLR-[A-Z0-9]{4}-[A-Z0-9]{4}|[A-Z0-9][A-Z0-9-]{2,23}[A-Z0-9])$/, "validation.invalidServiceId");

export const trackRepairIdSchema = z.object({
  repairId: repairIdSchema,
  /** Registered mobile: last 4 digits or the full number. Not needed when `k` (signed link) is valid. */
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v.length === 0 || v.length >= 4, V.invalidPhone)
    .optional(),
  k: z.string().trim().max(64).optional(),
});

/** Cryptographically secure single-use estimate approval token (separate from public Repair ID). */
export const approvalTokenSchema = z
  .string({ error: V.required })
  .trim()
  .regex(/^[A-Za-z0-9_-]{32,128}$/, V.invalidOption);

export const getEstimateByApprovalTokenSchema = z.object({
  token: approvalTokenSchema,
});

export const decideEstimateByTokenSchema = z.object({
  token: approvalTokenSchema,
  decision: z.enum(["approve", "reject"]),
  note: optionalText(500),
});

export const repairIdDecisionSchema = trackRepairIdSchema.extend({
  approvalToken: approvalTokenSchema,
  estimateId: idSchema,
  version: z.number().int().min(1),
  decision: z.enum(["approve", "reject"]),
  note: optionalText(500),
});

export const updateEstimatedDeliverySchema = z.object({
  serviceId: idSchema,
  estimatedDeliveryDate: dateKeySchema.nullable(),
  reason: optionalText(300),
});

export const issueEstimateApprovalTokenSchema = z.object({
  estimateId: idSchema,
  ttlHours: z.number().int().min(1).max(168).default(72),
});

export const revokeEstimateApprovalTokenSchema = z.object({
  estimateId: idSchema,
  reason: optionalText(300),
});

export const verifiedTrackSchema = trackRepairIdSchema;
export const verifiedDecisionSchema = repairIdDecisionSchema;

export const setAvailabilitySchema = z.object({ availability: z.enum(["available", "away"]) });

export const repairUpdateSchema = z.object({
  serviceId: idSchema,
  message: requiredText(3, 1000),
  visibility: z.enum(TIMELINE_VISIBILITY).default("customer"),
  attachments: attachmentsSchema,
  startRepair: z.boolean().default(false),
  markCompleted: z.boolean().default(false),
  partsDelayed: z.boolean().default(false),
});
export const requestPartsSchema = z.object({
  serviceId: idSchema,
  items: z.array(z.object({ inventoryItemId: idSchema.optional(), description: requiredText(2, 160), quantity: quantitySchema })).min(1).max(20),
  note: optionalText(500),
  ordered: z.boolean().default(false),
});
export const partsReceivedSchema = z.object({ serviceId: idSchema, note: optionalText(300) });
export const partsUsageSchema = z.object({ serviceId: idSchema, inventoryItemId: idSchema, quantity: quantitySchema, fromReservation: z.boolean().default(false) });
export const qualityTestingSchema = z.object({
  serviceId: idSchema,
  result: z.enum(["passed", "failed"]),
  checks: z.record(z.string().max(40), z.boolean()).default({}),
  notes: optionalText(1000),
  attachments: attachmentsSchema,
});
export const serviceIdSchema = z.object({ serviceId: idSchema, note: optionalText(500) });
export const deliverySchema = z.object({ serviceId: idSchema, collectedBy: requiredText(2, 80), handoverNote: optionalText(500), warrantyDays: z.number().int().min(0).max(730).optional(), overrideReason: optionalText(500) });

/* ---------------------------------- dealers --------------------------------- */

export const dealerProfileSchema = z.object({
  businessName: requiredText(2, 100),
  ownerName: requiredText(2, 80),
  phone: indianMobileSchema,
  email: emailSchema,
  address: requiredText(5, 250),
  city: requiredText(2, 60),
  businessType: z.enum(["retail_shop", "service_center", "corporate", "other"], { error: V.invalidOption }),
  discountBps: z.number().int().min(0).max(10000).default(0),
  notes: optionalText(1000),
});
export type DealerProfileInput = z.input<typeof dealerProfileSchema>;
export const updateDealerSchema = dealerProfileSchema.partial().extend({
  dealerId: idSchema,
  dealerPermissions: z.array(z.enum(DEALER_PERMISSIONS)).optional(),
});

export const dealerSubmissionSchema = z.object({
  endCustomerName: requiredText(2, 80),
  endCustomerPhone: indianMobileSchema,
  laptop: laptopSchema,
  problemCategory: z.enum(PROBLEM_CATEGORIES, { error: V.invalidOption }),
  problems: problemsSchema,
  /** Optional: the problem in the customer's words. */
  description: z.string().trim().max(1500, V.tooLong).default(""),
  physicalCondition: requiredText(3, 500),
  accessories: optionalText(300),
  images: z.array(storagePathSchema).max(8).default([]),
  voiceNote: storagePathSchema.optional(),
  preferredLocale: localeSchema,
  notes: optionalText(500),
  asDraft: z.boolean().default(false),
  clientRequestId: requestIdSchema,
});
export type DealerSubmissionInput = z.input<typeof dealerSubmissionSchema>;
/** Partial edit: fields that are not sent stay as they are (no defaults that could wipe saved data). */
export const updateDealerSubmissionSchema = dealerSubmissionSchema
  .omit({ clientRequestId: true, description: true, images: true, asDraft: true, problems: true })
  .partial()
  .extend({
    description: z.string().trim().max(1500, V.tooLong).optional(),
    problems: z.array(z.enum(PROBLEM_KEYS, { error: V.invalidOption })).max(12).optional(),
    images: z.array(storagePathSchema).max(8).optional(),
    submissionId: idSchema,
    submit: z.boolean().default(false),
  });
export const reviewSubmissionSchema = z.object({
  submissionId: idSchema,
  action: z.enum(["under_review", "request_info", "accept", "reject", "cancel"]),
  note: optionalText(1000),
  dealerPricePaise: paiseSchema.optional(),
});
export const convertSubmissionSchema = z.object({ submissionId: idSchema, assignedTechnicianId: idSchema.optional() });
export const dealerLedgerSchema = z.object({
  dealerId: idSchema,
  type: z.enum(DEALER_TXN_TYPES),
  amountPaise: z.number().int(V.invalidAmount),
  serviceId: idSchema.optional(),
  reference: optionalText(120),
  notes: optionalText(500),
  clientRequestId: requestIdSchema,
});

export const createDealerOrderSchema = z.object({
  kind: z.enum(DEALER_ORDER_KINDS, { error: V.invalidOption }),
  itemId: idSchema.optional(),
  itemTitle: requiredText(2, 160),
  sku: optionalText(60),
  quantity: z.number().int().min(1).max(500),
  requestedNotes: optionalText(1000),
  clientRequestId: requestIdSchema,
});

export const quoteDealerOrderSchema = z.object({
  orderId: idSchema,
  quotedUnitPricePaise: positivePaiseSchema,
  quoteNotes: optionalText(1000),
});

export const respondDealerOrderSchema = z.object({
  orderId: idSchema,
  decision: z.enum(["approve", "reject", "cancel"]),
  note: optionalText(500),
});

export const updateDealerOrderStatusSchema = z.object({
  orderId: idSchema,
  status: z.enum(DEALER_ORDER_STATUSES, { error: V.invalidOption }),
  paymentStatus: z.enum(["UNPAID", "PARTIAL", "PAID"]).optional(),
  invoiceRef: optionalText(80),
  statusNote: optionalText(500),
});

/* --------------------------------- finance ---------------------------------- */

export const paymentDeskSearchSchema = z.object({ q: z.string().trim().max(80).default("") });

export const createPaymentSchema = z.object({
  serviceId: idSchema,
  amountPaise: positivePaiseSchema,
  method: z.enum(PAYMENT_METHODS, { error: V.invalidOption }),
  reference: optionalText(120),
  notes: optionalText(500),
  clientRequestId: requestIdSchema,
});
export type CreatePaymentInput = z.input<typeof createPaymentSchema>;
export const refundSchema = z.object({
  serviceId: idSchema,
  amountPaise: positivePaiseSchema,
  method: z.enum(PAYMENT_METHODS),
  reason: requiredText(3, 500),
  reference: optionalText(120),
  clientRequestId: requestIdSchema,
});
export const reversalSchema = z.object({ paymentId: idSchema, reason: requiredText(3, 500), clientRequestId: requestIdSchema });
export const generateInvoiceSchema = z.object({ serviceId: idSchema, notes: optionalText(500) });

/* -------------------------------- inventory --------------------------------- */

export const inventoryItemSchema = z.object({
  name: requiredText(2, 120),
  sku: requiredText(2, 40),
  category: z.enum(INVENTORY_CATEGORIES, { error: V.invalidOption }),
  brand: optionalText(40),
  compatibleModels: z.array(requiredText(1, 80)).max(50).default([]),
  supplierId: idSchema.optional(),
  purchaseCostPaise: paiseSchema,
  sellingPricePaise: paiseSchema,
  minStock: z.number().int().min(0).max(100_000),
  location: optionalText(60),
});
export type InventoryItemInput = z.input<typeof inventoryItemSchema>;
export const updateInventoryItemSchema = inventoryItemSchema.partial().extend({ itemId: idSchema, active: z.boolean().optional() });
export const stockMovementSchema = z.object({
  itemId: idSchema,
  type: z.enum(INVENTORY_TXN_TYPES),
  quantity: z.number().int().refine((v) => v !== 0, V.invalidQuantity),
  serviceId: idSchema.optional(),
  reason: optionalText(300),
  unitCostPaise: paiseSchema.optional(),
  clientRequestId: requestIdSchema,
});
export const supplierSchema = z.object({ name: requiredText(2, 100), phone: indianMobileSchema.optional(), email: optionalEmailSchema, address: optionalText(250), notes: optionalText(500) });

/* -------------------------------- attendance -------------------------------- */

/** Staff check-in evidence. Blink liveness is checked on the device; it never proves identity (the signed-in account does). */
export const checkInSchema = z
  .object({
    photoUrl: z.string().trim().max(2048).refine(isSafeMediaReference, V.invalidOption).optional(),
    blinkVerified: z.boolean().optional(),
  })
  .strict()
  .default({});

export const attendanceStatusOverrideSchema = z.enum(["auto", "present", "half_day", "absent"]);

export const attendanceCorrectionSchema = z
  .object({
    staffId: idSchema,
    date: dateKeySchema,
    checkIn: timeOfDaySchema.optional(),
    checkOut: timeOfDaySchema.optional(),
    statusOverride: attendanceStatusOverrideSchema.optional(),
    reason: requiredText(5, 300),
  })
  .superRefine((d, ctx) => {
    const isAbsent = d.statusOverride === "absent";
    if (!isAbsent && !d.checkIn) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: V.required, path: ["checkIn"] });
    }
    if (!isAbsent && d.checkIn && d.checkOut && d.checkOut <= d.checkIn) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: V.checkOutAfterCheckIn, path: ["checkOut"] });
    }
  });
export const attendanceAbsentSchema = z.object({ staffId: idSchema, date: dateKeySchema, reason: requiredText(5, 300) });
export const leaveRequestSchema = z
  .object({ from: dateKeySchema, to: dateKeySchema, reason: requiredText(3, 300) })
  .refine((d) => d.from <= d.to, { message: V.invalidTimeRange, path: ["to"] });
export const leaveDecisionSchema = z.object({ leaveId: idSchema, decision: z.enum(["approved", "rejected"]), note: optionalText(300) });
/** Staff: "I'm coming late today" — after the 11:00 AM check-in cutoff. */
export const lateArrivalRequestSchema = z.object({ expectedTime: timeOfDaySchema, reason: requiredText(3, 300) });
/** Admin: approve (adds today's attendance from the arrival time) or reject a late arrival request. */
export const lateArrivalDecisionSchema = z
  .object({ requestId: idSchema, decision: z.enum(["approved", "rejected"]), checkIn: timeOfDaySchema.optional(), note: optionalText(300) })
  .refine((d) => d.decision === "approved" || (d.note ?? "").length >= 3, { message: V.required, path: ["note"] });

/* ------------------------------ users & profiles ---------------------------- */

const optionalDateKey = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), V.invalidDate)
  .transform((v) => (v === "" ? undefined : v))
  .optional();

export const createManagedUserSchema = z.object({
  role: z.enum(["staff", "admin"]),
  displayName: requiredText(2, 80),
  email: emailSchema,
  phone: indianMobileSchema,
  designation: z.enum(STAFF_DESIGNATIONS).default("technician"),
  department: optionalText(80),
  employeeId: optionalText(40),
  joiningDate: optionalDateKey,
  invitationMessage: optionalText(300),
  sendEmail: z.boolean().optional().default(false),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
});
/** Admin-only direct staff registration. There is deliberately no role field: the server always assigns "staff". */
export const registerStaffSchema = z
  .object({
    displayName: requiredText(2, 80),
    email: emailSchema,
    phone: indianMobileSchema.optional(),
    designation: z.enum(STAFF_DESIGNATIONS).default("technician"),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: V.passwordMismatch });
export type RegisterStaffInput = z.input<typeof registerStaffSchema>;
export type CreateManagedUserInput = z.input<typeof createManagedUserSchema>;
export const updateManagedUserSchema = z.object({
  uid: idSchema,
  displayName: requiredText(2, 80).optional(),
  phone: indianMobileSchema.optional(),
  designation: z.enum(STAFF_DESIGNATIONS).optional(),
  department: optionalText(80),
  employeeId: optionalText(40),
  joiningDate: optionalDateKey,
});
export const userStatusSchema = z.object({ uid: idSchema, status: z.enum(ACCOUNT_STATUSES).exclude(["invited"]), reason: requiredText(3, 300) });
export const deleteManagedUserSchema = z.object({ uid: idSchema, reason: requiredText(3, 300) });
export const changeUserRoleSchema = z.object({
  uid: idSchema,
  role: z.enum(["staff", "dealer", "admin"]),
  designation: z.enum(STAFF_DESIGNATIONS).optional(),
  reason: requiredText(3, 300),
});
export const resetUserAccessSchema = z.object({ uid: idSchema, reason: optionalText(300) });
export const uidSchema = z.object({ uid: idSchema });
export const resendInvitationSchema = z.object({
  uid: idSchema,
  sendEmail: z.boolean().optional().default(false),
});
export const revokeInvitationSchema = z.object({
  uid: idSchema,
  reason: optionalText(300),
});
export const updatePermissionsSchema = z.object({ uid: idSchema, permissions: z.array(z.enum(PERMISSIONS)) });
export const validateInvitationSchema = z.object({ token: z.string().trim().min(20).max(200) });
export const completeInvitationSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: passwordSchema,
  email: optionalEmailSchema,
});
export const createDealerAccountSchema = dealerProfileSchema.extend({
  createLogin: z.boolean().default(true),
  dealerPermissions: z.array(z.enum(DEALER_PERMISSIONS)).optional(),
});

/* ------------------------------ invitations --------------------------------- */

const optionalIndianMobileSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(indianMobileSchema.optional());

export const invitationTokenSchema = z
  .string({ error: V.required })
  .trim()
  .regex(/^[A-Za-z0-9_-]{32,128}$/, V.invalidOption);

export const createStaffInvitationSchema = z
  .object({
    displayName: requiredText(2, 80),
    email: emailSchema,
    phone: optionalIndianMobileSchema,
    designation: z.enum(STAFF_DESIGNATIONS).default("technician"),
    permissions: z.array(z.enum(PERMISSIONS)).min(1, V.required),
    notes: optionalText(500),
    expiresInHours: z.number().int().min(1).max(720).default(72),
  })
  .strict();
export type CreateStaffInvitationInput = z.input<typeof createStaffInvitationSchema>;

export const createDealerInvitationSchema = z
  .object({
    ownerName: requiredText(2, 80),
    businessName: requiredText(2, 100),
    email: emailSchema,
    phone: optionalIndianMobileSchema,
    address: optionalText(250),
    city: optionalText(60),
    businessType: z.enum(["retail_shop", "service_center", "corporate", "other"], { error: V.invalidOption }).default("retail_shop"),
    discountBps: z.number().int().min(0).max(10000).default(0),
    dealerPermissions: z.array(z.enum(DEALER_PERMISSIONS)).min(1, V.required).default([...DEFAULT_DEALER_PERMISSIONS]),
    notes: optionalText(1000),
    expiresInHours: z.number().int().min(1).max(720).default(72),
  })
  .strict();
export type CreateDealerInvitationInput = z.input<typeof createDealerInvitationSchema>;

export const getInvitationByTokenSchema = z.object({ token: invitationTokenSchema }).strict();

export const acceptInvitationSchema = z
  .object({
    token: invitationTokenSchema,
    displayName: requiredText(2, 80).optional(),
  })
  .strict();

export const revokeInvitationRecordSchema = z
  .object({
    invitationId: idSchema,
    reason: optionalText(300),
  })
  .strict();

export const regenerateInvitationSchema = z
  .object({
    invitationId: idSchema,
    expiresInHours: z.number().int().min(1).max(720).default(72),
  })
  .strict();

export const listInvitationsSchema = z
  .object({
    role: z.enum(INVITATION_ROLES).optional(),
    status: z.enum(INVITATION_STATUSES).optional(),
    limit: z.number().int().min(1).max(200).default(100),
  })
  .strict();

export const updateMyProfileSchema = z.object({
  displayName: requiredText(2, 80).optional(),
  preferredLocale: localeSchema.optional(),
  email: optionalEmailSchema,
  whatsappConsent: z.boolean().optional(),
});

/* ------------------------- WhatsApp Click-to-Chat -------------------------- */

const waTemplateText = z.string().trim().min(10, V.tooShort).max(1500, V.tooLong);
/** Keep in sync with WA_TEMPLATE_KEYS in @lsc/business-rules (checked by a unit test). */
export const WA_TEMPLATE_KEY_VALUES = ["received", "order_balance", "estimate", "ready", "payment", "delivered", "thank_you"] as const;
/** Editable template keys: the repair messages plus the offers/promotions message. */
export const WA_EDITABLE_TEMPLATE_KEYS = [...WA_TEMPLATE_KEY_VALUES, "offer", "laptop"] as const;
/** Owner edits the WhatsApp Click-to-Chat templates. Missing keys keep the built-in defaults. */
export const saveWhatsAppTemplatesSchema = z.object(Object.fromEntries(WA_EDITABLE_TEMPLATE_KEYS.map((k) => [k, waTemplateText.optional()])) as Record<(typeof WA_EDITABLE_TEMPLATE_KEYS)[number], z.ZodOptional<typeof waTemplateText>>);
/** Activity history: the owner opened WhatsApp with a prefilled message (it is NOT a delivery receipt). */
export const orderBalanceSchema = z.object({ serviceId: idSchema });
export const logWhatsAppOpenedSchema = z.object({
  serviceId: idSchema,
  template: z.enum(WA_TEMPLATE_KEY_VALUES, { error: V.invalidOption }),
});

/** Admin picks which Google Business Profile location's reviews to sync. */
export const selectGbpLocationSchema = z.object({
  accountId: z.string().trim().regex(/^\d{1,40}$/, V.invalidOption),
  locationId: z.string().trim().regex(/^\d{1,40}$/, V.invalidOption),
});

/* ---------------------------- offers & promotions ----------------------------- */

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, V.invalidOption);
/** Create or edit an offer (admin). Prices are in paise; a percent discount is 1–95. */
export const saveOfferSchema = z
  .object({
    offerId: idSchema.optional(),
    title: requiredText(3, 90),
    description: z.string().trim().max(600, V.tooLong).default(""),
    discountType: z.enum(["percent", "fixed", "none"], { error: V.invalidOption }).default("none"),
    discountPercent: z.coerce.number().int().min(1).max(95).optional().nullable(),
    discountAmountPaise: paiseSchema.optional().nullable(),
    originalPricePaise: paiseSchema.optional().nullable(),
    offerPricePaise: paiseSchema.optional().nullable(),
    startsOn: ymd,
    endsOn: ymd,
    appliesTo: z.array(z.string().trim().min(2).max(60)).max(12).default([]),
    imageUrl: z.string().trim().max(2048).regex(/^https:\/\//, "Upload the banner again.").optional().nullable(),
    terms: z.string().trim().max(800, V.tooLong).default(""),
    active: z.boolean().default(true),
    clientRequestId: requestIdSchema.optional(),
  })
  .superRefine((o, ctx) => {
    if (o.endsOn < o.startsOn) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "The end date must be on or after the start date." });
    if (o.discountType === "percent" && !o.discountPercent) ctx.addIssue({ code: "custom", path: ["discountPercent"], message: "Enter the discount percentage." });
    if (o.discountType === "fixed" && !o.discountAmountPaise) ctx.addIssue({ code: "custom", path: ["discountAmountPaise"], message: "Enter the discount amount." });
    if (o.originalPricePaise && o.offerPricePaise && o.offerPricePaise > o.originalPricePaise) ctx.addIssue({ code: "custom", path: ["offerPricePaise"], message: "The offer price must not be more than the original price." });
  });
export const offerIdSchema = z.object({ offerId: idSchema });
export const promotionRecipientsSchema = z.object({ consentedOnly: z.boolean().default(true) });
export const setOfferActiveSchema = z.object({ offerId: idSchema, active: z.boolean() });

/* ------------------------------ simple repair flow ----------------------------- */

export const REPAIR_STAGE_VALUES = ["received", "diagnosis", "estimate", "approval", "repair", "repaired", "quality_check", "ready", "payment", "delivered"] as const;
/** Move a repair to a workflow stage (shop owner's one-tap status update). */
export const setRepairStageSchema = z.object({
  serviceId: idSchema,
  stage: z.enum(REPAIR_STAGE_VALUES, { error: V.invalidOption }),
  note: optionalText(500),
});
/** Edit the main details of a repair record (customer, laptop, problem, estimate). */
export const updateRepairDetailsSchema = z.object({
  serviceId: idSchema,
  customerName: requiredText(2, 80),
  customerPhone: indianMobileSchema,
  brand: requiredText(1, 40),
  model: requiredText(1, 80),
  problems: z.array(z.enum(PROBLEM_KEYS, { error: V.invalidOption })).max(12).optional(),
  problemDescription: z.string().trim().max(1500, V.tooLong).default(""),
  estimatedAmountPaise: paiseSchema.nullable().optional(),
});

/* --------------------------------- settings --------------------------------- */

const socialField = (k: SocialKey) =>
  z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v, c) => {
      if (!v) return undefined;
      const url = normalizeSocial(k, v);
      if (!url) {
        c.addIssue({ code: "custom", message: `Enter a ${k === "x" ? "X" : k} handle or link` });
        return z.NEVER;
      }
      return url;
    });
export const businessProfileSchema = z.object({
  businessName: requiredText(2, 80),
  legalName: optionalText(120),
  /** Editable in Admin Settings and hidden publicly until explicitly confirmed. */
  shopNumber: optionalText(40),
  shopNumberConfirmed: z.boolean().optional(),
  tagline: optionalText(120),
  phone: indianMobileSchema,
  whatsappNumber: indianMobileSchema.optional(),
  alternatePhone: indianMobileSchema.optional(),
  thirdPhone: indianMobileSchema.optional(),
  email: emailSchema,
  address: requiredText(5, 200),
  landmark: optionalText(120),
  city: requiredText(2, 60),
  state: requiredText(2, 60),
  pincode: pincodeSchema,
  gstin: gstinSchema,
  mapUrl: z.url().optional().or(z.literal("").transform(() => undefined)),
  /** Optional "Embed a map" iframe src from Google Maps (Share → Embed a map). */
  mapEmbedUrl: z
    .url()
    .refine((u) => /^https:\/\/www\.google\.com\/maps\/embed\?/.test(u), V.invalidMapEmbed)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  youtubeUrl: z.url().optional().or(z.literal("").transform(() => undefined)),
  facebookUrl: z.url().optional().or(z.literal("").transform(() => undefined)),
  /** Handle (@name) or link; stored as a clean https link for that platform. */
  instagramUrl: socialField("instagram"),
  linkedinUrl: socialField("linkedin"),
  xUrl: socialField("x"),
  telegramUrl: socialField("telegram"),
  defaultLocale: localeSchema,
  timezone: z.literal(DEFAULT_TIMEZONE),
  currency: z.literal(DEFAULT_CURRENCY),
});
export type BusinessProfileInput = z.input<typeof businessProfileSchema>;
export type BusinessProfileOutput = z.output<typeof businessProfileSchema>;

export const workingHoursDaySchema = z
  .object({ day: z.number().int().min(0).max(6), open: z.boolean(), from: timeOfDaySchema, to: timeOfDaySchema })
  .refine((d) => !d.open || d.from < d.to, { message: V.invalidTimeRange, path: ["to"] });
export const workingHoursSchema = z.array(workingHoursDaySchema).length(7);

const prefix = z.string().trim().toUpperCase().regex(/^[A-Z]{1,6}$/, V.invalidPrefix);

export const settingsUpdateSchema = z.object({
  profile: businessProfileSchema.optional(),
  workingHours: workingHoursSchema.optional(),
  holidays: z.array(dateKeySchema).max(100).optional(),
  booking: z.object({ maxPerSlot: z.number().int().min(1).max(50), maxDaysAhead: z.number().int().min(1).max(180), slots: z.array(timeOfDaySchema).min(1).max(24) }).optional(),
  numbering: z.object({ booking: prefix, service: prefix, dealer: prefix, submission: prefix, invoice: prefix, payment: prefix, estimate: prefix }).optional(),
  tax: z.object({ gstRateBps: z.number().int().min(0).max(5000), pricesIncludeTax: z.boolean(), taxLabel: requiredText(2, 20) }).optional(),
  warranty: z.object({ defaultDays: z.number().int().min(0).max(730), terms: optionalText(2000) }).optional(),
  payments: z.object({ allowAdvance: z.boolean(), methods: z.array(z.enum(PAYMENT_METHODS)).min(1) }).optional(),
  attendance: z
    .object({
      shiftStart: timeOfDaySchema,
      graceMinutes: z.number().int().min(0).max(120),
      shiftEnd: timeOfDaySchema.optional(),
      earlyLeaveGraceMinutes: z.number().int().min(0).max(240).optional(),
      halfDayBelowHours: z.number().min(0.5).max(16).optional(),
      monthlyWorkingDays: z.number().int().min(1).max(31).optional(),
      weeklyOffDays: z.array(z.number().int().min(0).max(6)).max(6).optional(),
      includeNationalHolidays: z.boolean().optional(),
      workingOnHolidays: z.array(dateKeySchema).max(60).optional(),
      extraHolidays: z.array(z.object({ date: dateKeySchema, name: requiredText(2, 60) })).max(60).optional(),
    })
    .superRefine((a, ctx) => {
      const end = a.shiftEnd ?? "22:00";
      if (end <= a.shiftStart) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Shift end must be after shift start.", path: ["shiftEnd"] });
        return;
      }
      if (typeof a.halfDayBelowHours === "number") {
        const [sh, sm] = a.shiftStart.split(":").map(Number);
        const [eh, em] = end.split(":").map(Number);
        const shiftHours = ((eh ?? 22) * 60 + (em ?? 0) - ((sh ?? 10) * 60 + (sm ?? 0))) / 60;
        if (a.halfDayBelowHours >= shiftHours) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Half-day threshold must be less than the ${shiftHours.toFixed(1)}-hour shift duration.`,
            path: ["halfDayBelowHours"],
          });
        }
      }
    })
    .optional(),
  invoiceTerms: optionalText(2000),
});
export type SettingsUpdateInput = z.input<typeof settingsUpdateSchema>;

/* -------------------------------- refurbished ------------------------------- */

export const refurbishedPublishSchema = z.object({ listingId: idSchema, published: z.boolean() });
export const refurbishedListingSchema = z
  .object({
  listingId: idSchema.optional(),
  title: requiredText(3, 120),
  brand: requiredText(1, 40),
  model: requiredText(1, 80),
  processor: optionalText(80),
  ramGb: z.number().int().min(1).max(256).optional(),
  storage: optionalText(60),
  display: optionalText(60),
  graphics: optionalText(80),
  batteryCondition: optionalText(80),
  serialNumber: optionalText(60),
  /** Longer description shown on the product page. */
  description: optionalText(2000),
  grade: z.enum(REFURBISHED_GRADES, { error: V.invalidOption }),
  conditionNotes: optionalText(500),
  pricePaise: z.number().int().min(100, V.invalidAmount).max(100_000_000, V.invalidAmount),
  /** Discount off the price shown to customers (paise). Selling price = price − discount. */
  discountPaise: z.number().int().min(0, V.invalidAmount).max(100_000_000, V.invalidAmount).optional().default(0),
  warrantyMonths: z.number().int().min(0).max(36),
  images: z
    .array(
      z
        .string()
        .trim()
        .max(1000)
        .refine((v) => /^refurbished\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(v) || (isSafeMediaReference(v) && mediaObjectPath(v).startsWith("refurbished/")), V.invalidOption),
    )
    .max(8)
    .default([]),
  status: z.enum(REFURBISHED_STATUSES).default("available"),
})
  .refine((v) => (v.discountPaise ?? 0) < v.pricePaise, { message: "Discount must be less than the price.", path: ["discountPaise"] });

export const reportSchema = z
  .object({
    type: z.enum(["bookings", "services", "technicians", "dealers", "revenue", "payments", "inventory"]),
    from: dateKeySchema,
    to: dateKeySchema,
    technicianId: idSchema.optional(),
    dealerId: idSchema.optional(),
    status: z.string().max(40).optional(),
  })
  .refine((d) => d.from <= d.to, { message: V.invalidTimeRange, path: ["to"] });

export const trackServiceSchema = trackRepairIdSchema;
export const contactRequestSchema = z.object({ name: requiredText(2, 80), phone: indianMobileSchema, message: requiredText(10, 1000), clientRequestId: requestIdSchema });
export const notificationReadSchema = z.object({ notificationId: idSchema });
/** Repair ID / Laptop ID: upper-case letters, digits and dashes (e.g. RLR-AB12-CD34, LT-00042). */
const businessIdentifier = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{2,23}[A-Z0-9]$/, { message: "Use 4–25 letters, numbers or dashes." });
export const SERVICE_PHOTO_CATEGORIES = ["condition", "damage", "progress", "component", "completed", "other"] as const;
export const addServicePhotosSchema = z.object({
  serviceId: idSchema,
  category: z.enum(SERVICE_PHOTO_CATEGORIES),
  caption: optionalText(200),
  urls: z.array(z.string().trim().min(10).max(500)).min(1).max(20),
});
export const removeServicePhotoSchema = z.object({ serviceId: idSchema, photoId: idSchema, reason: optionalText(200) });
/* ------------------------------ digital profiles ---------------------------- */
/** Words that are site pages/sections and can never be a profile username. */
export const RESERVED_USERNAMES = [
  "about", "admin", "api", "approve", "blog", "brands", "contact", "dealer", "dealers", "favicon", "forgot-password", "gallery",
  "icons", "images", "intro", "invite", "laptop-repair-karimnagar", "laptops", "login", "logout", "manifest", "privacy", "profile",
  "refurbished", "reviews", "robots", "services", "setup", "sitemap", "slot", "staff", "support", "sw", "terms", "track", "brand",
  "help", "home", "index", "laptoprefix", "rajesh", "rajeshlaptoprepairs", "root", "settings", "static", "www", "_next",
] as const;
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$/, { message: "Use 3–30 letters, numbers, dots, dashes or underscores (start and end with a letter or number)." })
  .refine((u) => !(RESERVED_USERNAMES as readonly string[]).includes(u), { message: "This username is reserved. Please choose another." });
/** Website: only http(s) links (never javascript:/data:). "example.com" becomes "https://example.com". */
const optUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() && !/^[a-z][a-z0-9+.-]*:/i.test(v.trim()) ? `https://${v.trim()}` : v),
  z.union([z.string().trim().max(200).url({ message: "Enter a valid web address, e.g. https://example.com" }).refine((u) => /^https?:\/\/[^\s/]+\.[^\s]+/i.test(u), { message: "Enter a web address starting with https://" }), z.literal("")]).optional(),
);
/* ------------------------------ profile design ------------------------------ */

const hexColor = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1D4ED8");
export const profileThemeSchema = z
  .object({
    template: z.enum(PROFILE_TEMPLATES).default("classic"),
    accent: hexColor.default(DEFAULT_PROFILE_THEME.accent),
    background: z.enum(PROFILE_BACKGROUNDS).default("light"),
    font: z.enum(PROFILE_FONTS).default("sans"),
    buttonShape: z.enum(PROFILE_BUTTON_SHAPES).default("rounded"),
    buttonStyle: z.enum(PROFILE_BUTTON_STYLES).default("solid"),
    shadow: z.enum(PROFILE_SHADOWS).default("soft"),
    border: z.boolean().default(true),
    avatarShape: z.enum(PROFILE_AVATAR_SHAPES).default("circle"),
    align: z.enum(PROFILE_ALIGNS).default("center"),
    coverHeight: z.enum(PROFILE_COVER_HEIGHTS).default("short"),
  })
  .prefault({});

export const profileButtonsSchema = z
  .object(Object.fromEntries(PROFILE_BUTTON_KEYS.map((k) => [k, z.boolean().default(true)])) as Record<ProfileButtonKey, z.ZodDefault<z.ZodBoolean>>)
  .prefault({});

/** Each social accepts a handle ("@name") or a link to that platform; stored as a clean https link. */
export const profileSocialsSchema = z
  .object({ instagram: socialField("instagram"), youtube: socialField("youtube"), facebook: socialField("facebook"), linkedin: socialField("linkedin"), x: socialField("x"), telegram: socialField("telegram") })
  .partial()
  .prefault({});

const httpUrl = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`))
  .refine((u) => {
    const x = parseUrl(u);
    return !!x && (x.protocol === "https:" || x.protocol === "http:") && x.hostname.includes(".");
  }, "Enter a web address like https://example.com");

export const customLinkSchema = z.object({
  id: z.string().trim().regex(/^[A-Za-z0-9_-]{4,40}$/),
  label: requiredText(1, 40),
  url: httpUrl,
  icon: z.enum(CUSTOM_LINK_ICONS).default("link"),
});

/* --------------------------------- QR style --------------------------------- */

export const QR_DOT_TYPES = ["square", "dots", "rounded", "classy", "classy-rounded", "extra-rounded"] as const;
export const QR_CORNER_SQUARE_TYPES = ["square", "dot", "extra-rounded", "rounded", "classy", "classy-rounded"] as const;
export const QR_CORNER_DOT_TYPES = ["square", "dot", "rounded", "classy", "extra-rounded"] as const;
export const QR_FRAME_STYLES = ["none", "simple", "rounded", "badge", "ticket"] as const;
export const QR_LOGO_SHAPES = ["none", "circle", "rounded", "square"] as const;
/** A logo is either a built-in asset or a small image the person uploaded (kept as a data URL). */
const qrLogoSrc = z
  .string()
  .max(200_000, "Logo is too large. Use a smaller image.")
  .regex(/^(\/brand\/[a-z0-9-]+\.(webp|png|jpg)|data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/, "Upload the logo again.");

export const qrStyleSchema = z
  .object({
    dotType: z.enum(QR_DOT_TYPES).default("rounded"),
    cornerSquareType: z.enum(QR_CORNER_SQUARE_TYPES).default("extra-rounded"),
    cornerDotType: z.enum(QR_CORNER_DOT_TYPES).default("dot"),
    fg: hexColor.default("#0B2E83"),
    fg2: hexColor.nullable().default(null),
    gradientType: z.enum(["linear", "radial"]).default("linear"),
    gradientRotation: z.number().int().min(0).max(360).default(45),
    cornerColor: hexColor.nullable().default(null),
    bg: hexColor.default("#FFFFFF"),
    transparent: z.boolean().default(false),
    ecc: z.enum(["L", "M", "Q", "H"]).default("Q"),
    /** Quiet zone around the code, in modules (2+ keeps it scannable). */
    quietZone: z.number().int().min(1).max(8).default(3),
    logo: z
      .object({
        src: qrLogoSrc.nullable().default(null),
        size: z.number().min(0.1).max(0.4).default(0.25),
        padding: z.number().int().min(0).max(20).default(6),
        shape: z.enum(QR_LOGO_SHAPES).default("circle"),
        bg: hexColor.nullable().default("#FFFFFF"),
      })
      .prefault({}),
    frame: z
      .object({
        style: z.enum(QR_FRAME_STYLES).default("none"),
        color: hexColor.default("#0B2E83"),
        text: z.string().trim().max(32).default("Scan me"),
        textColor: hexColor.default("#FFFFFF"),
      })
      .prefault({}),
  })
  .prefault({});
export type QrStyle = z.output<typeof qrStyleSchema>;

export const QR_CONTENT_TYPES = ["business", "profile", "social", "website", "whatsapp", "vcard", "wifi", "email", "phone", "location", "payment", "event", "app", "text"] as const;
export type QrContentType = (typeof QR_CONTENT_TYPES)[number];

export const saveQrDesignSchema = z.object({
  designId: idSchema.optional(),
  name: requiredText(1, 60),
  type: z.enum(QR_CONTENT_TYPES),
  /** The form values for this type (e.g. ssid/password for Wi-Fi). */
  fields: z.record(z.string().regex(/^[a-zA-Z0-9]{1,30}$/), z.string().max(2000)).refine((r) => Object.keys(r).length <= 20, "Too many fields"),
  /** The exact text the QR encodes (built in the studio from the fields). */
  payload: z.string().min(1, "Fill in the QR content first.").max(2000, "Too much content for one QR code."),
  style: qrStyleSchema,
  clientRequestId: requestIdSchema,
});
export const qrDesignRefSchema = z.object({ designId: idSchema });

export const saveDigitalProfileSchema = z.object({
  username: usernameSchema,
  displayName: requiredText(2, 80),
  designation: z.string().trim().max(80).optional(),
  company: z.string().trim().max(100).optional(),
  about: z.string().trim().max(400).optional(),
  phone: z.union([indianMobileSchema, z.literal("")]).optional(),
  whatsapp: z.union([indianMobileSchema, z.literal("")]).optional(),
  email: z.union([z.string().trim().toLowerCase().email().max(120), z.literal("")]).optional(),
  website: optUrl,
  photoUrl: z.string().trim().max(2048).regex(/^(https:\/\/|\/api\/media\/)/, "Upload the photo again.").optional().nullable(),
  coverUrl: z.string().trim().max(2048).regex(/^(https:\/\/|\/api\/media\/)/, "Upload the photo again.").optional().nullable(),
  showPhone: z.boolean().default(true),
  showWhatsapp: z.boolean().default(true),
  showEmail: z.boolean().default(true),
  published: z.boolean().default(true),
  logoUrl: z.string().trim().max(2048).regex(/^(https:\/\/|\/api\/media\/)/, "Upload the logo again.").optional().nullable(),
  theme: profileThemeSchema,
  buttons: profileButtonsSchema,
  socials: profileSocialsSchema,
  customLinks: z.array(customLinkSchema).max(MAX_CUSTOM_LINKS, `Up to ${MAX_CUSTOM_LINKS} links`).default([]),
  /** Optional styled QR for the profile card (made in the QR Studio). */
  qrStyle: qrStyleSchema.nullable().optional(),
});

/** Admin: hide (delete) or restore an Activity log entry. Entries are never erased. */
export const setAuditLogHiddenSchema = z.object({ auditId: idSchema, hidden: z.boolean(), reason: z.string().trim().max(300).optional() });

/** Admin: remove a repair created by mistake (soft delete; blocked once money was recorded). */
export const deleteServiceJobSchema = z.object({ serviceId: idSchema, reason: requiredText(5, 300) });
export const updateRepairIdentifiersSchema = z.object({
  serviceId: idSchema,
  repairId: businessIdentifier.optional(),
  /** Empty string clears the Laptop ID. */
  laptopId: z.union([businessIdentifier, z.literal("")]).optional(),
  reason: requiredText(3, 300),
});
export const pushTokenSchema = z.object({ token: z.string().trim().min(20).max(4096), userAgent: z.string().trim().max(300).optional() });
export const pushTokenRemoveSchema = z.object({ token: z.string().trim().min(20).max(4096) });

/* ------------------------- initial admin bootstrap -------------------------- */

export const bootstrapAdminSchema = z
  .object({
    displayName: requiredText(2, 80),
    email: emailSchema.transform((v) => v.toLowerCase()),
    password: passwordSchema,
    confirmPassword: z.string({ error: V.required }).min(1, V.required),
    businessName: requiredText(2, 120),
    businessEmail: emailSchema.transform((v) => v.toLowerCase()),
    businessPhone: indianMobileSchema,
    address: requiredText(5, 200),
    city: requiredText(2, 60).default("Karimnagar"),
    state: requiredText(2, 60).default("Telangana"),
    pincode: pincodeSchema.default("505001"),
    defaultLocale: localeSchema.default("en"),
  })
  .refine((d) => d.password === d.confirmPassword, { message: V.passwordMismatch, path: ["confirmPassword"] });

/* ----------------------------- media & gallery ------------------------------ */

export const INSTAGRAM_POST_RE = /^https:\/\/(www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/[A-Za-z0-9_-]+\/?(\?.*)?$/i;

export const upsertMediaItemSchema = z
  .object({
    mediaId: idSchema.optional(),
    type: z.enum(MEDIA_ITEM_TYPES, { error: V.invalidOption }),
    category: optionalText(40),
    altText: optionalText(160),
    title: requiredText(2, 120),
    caption: optionalText(500),
    instagramUrl: z.string().trim().max(400).optional().transform((v) => (v ? v : undefined)),
    storagePath: z
      .string()
      .trim()
      .max(1000)
      .refine((v) => /^gallery\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(v) || isSafeMediaReference(v), V.invalidOption)
      .optional(),
    thumbnailPath: z
      .string()
      .trim()
      .max(1000)
      .refine((v) => /^gallery\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(v) || isSafeMediaReference(v), V.invalidOption)
      .optional(),
    displayOrder: z.number().int().min(0).max(9999).default(0),
    active: z.boolean().default(true),
  })
  .refine((d) => d.type !== "instagram" || (!!d.instagramUrl && INSTAGRAM_POST_RE.test(d.instagramUrl)), {
    message: V.invalidOption,
    path: ["instagramUrl"],
  })
  .refine((d) => d.type === "instagram" || !!d.storagePath, {
    message: V.required,
    path: ["storagePath"],
  });

export const deleteMediaItemSchema = z.object({ mediaId: idSchema });

/* -------------------------------- expenses ---------------------------------- */

export const createExpenseSchema = z.object({
  date: dateKeySchema,
  category: z.enum(EXPENSE_CATEGORIES, { error: V.invalidOption }),
  title: requiredText(2, 140),
  amountPaise: positivePaiseSchema,
  method: z.enum(PAYMENT_METHODS, { error: V.invalidOption }),
  vendor: optionalText(120),
  notes: optionalText(500),
  clientRequestId: requestIdSchema,
});

/** Money summary for a date range (India dates, inclusive; at most about 3 years). */
export const getMoneySummarySchema = z
  .object({ from: dateKeySchema, to: dateKeySchema })
  .refine((v) => v.from <= v.to, { message: "Start date must be before the end date.", path: ["from"] });

export const deleteExpenseSchema = z.object({ expenseId: idSchema, reason: requiredText(3, 300) });

/* ---------------------------- dealer laptop sales --------------------------- */

const optNum = (min: number, max: number, int = false) => {
  const base = int ? z.number({ error: V.invalidOption }).int(V.invalidOption) : z.number({ error: V.invalidOption });
  return base.min(min, V.invalidOption).max(max, V.invalidOption).nullish().transform((v) => v ?? null);
};
const optStr = (max: number) =>
  z
    .string()
    .trim()
    .max(max, V.tooLong)
    .nullish()
    .transform((v) => (v ? v : null));

/** Technical specifications — all optional, because dealers must never be pushed to invent them. */
export const productSpecificationsSchema = z.object({
  processorBrand: optStr(40),
  processorModel: optStr(80),
  processorGeneration: optStr(40),
  ramGb: optNum(1, 256, true),
  ramType: optStr(30),
  storageType: z.enum(PRODUCT_STORAGE_TYPES, { error: V.invalidOption }).nullish().transform((v) => v ?? null),
  storageGb: optNum(16, 16384, true),
  graphics: optStr(80),
  graphicsMemoryGb: optNum(0, 64, true),
  displaySizeInches: optNum(10, 20),
  displayResolution: optStr(40),
  operatingSystem: optStr(60),
  batteryCondition: optStr(120),
  keyboardLayout: optStr(40),
  colour: optStr(40),
  weightKg: optNum(0.5, 6),
});

/** Ids are generated by the dealer's browser (Firestore auto-id style) so images can be uploaded before the first save. */
export const productIdSchema = z.string().trim().regex(/^[A-Za-z0-9]{20,28}$/, V.invalidOption);
/** A listing photo: an HTTPS URL from the media provider (or a legacy object path) inside dealers/{id}/products/{listing}/. */
export const productImagePathSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => isSafeMediaReference(v) && /(^|\/)dealers\/[A-Za-z0-9_-]+\/products\/[A-Za-z0-9]{20,28}\/[^/]+$/.test(mediaObjectPath(v)), V.invalidOption);
/** ₹1 to ₹1 crore, in paise. */
const productPaise = z.number({ error: V.invalidAmount }).int(V.invalidAmount).min(100, V.invalidAmount).max(1_000_000_000, V.invalidAmount);

export const saveDealerProductSchema = z
  .object({
    productId: productIdSchema,
    title: requiredText(5, 120),
    brand: z.enum(PRODUCT_BRANDS, { error: V.invalidOption }),
    model: requiredText(1, 80),
    category: z.enum(PRODUCT_CATEGORIES, { error: V.invalidOption }),
    condition: z.enum(PRODUCT_CONDITIONS, { error: V.invalidOption }),
    shortDescription: requiredText(10, 200),
    description: requiredText(20, 4000),
    specifications: productSpecificationsSchema,
    pricePaise: productPaise,
    originalPricePaise: productPaise.nullish().transform((v) => v ?? null),
    priceNegotiable: z.boolean().default(false),
    offerDescription: optStr(300),
    images: z.array(productImagePathSchema).max(MAX_PRODUCT_IMAGES, V.tooLong).default([]),
    availability: z.enum(["available", "unavailable"], { error: V.invalidOption }).default("available"),
    quantity: z.number({ error: V.invalidQuantity }).int(V.invalidQuantity).min(1, V.invalidQuantity).max(999, V.invalidQuantity).default(1),
    warranty: z.object({
      available: z.boolean().default(false),
      durationMonths: optNum(1, 60, true),
      description: optStr(500),
    }),
    returnPolicy: optStr(500),
  })
  .superRefine((d, ctx) => {
    if (d.originalPricePaise !== null && d.originalPricePaise <= d.pricePaise) {
      ctx.addIssue({ code: "custom", path: ["originalPricePaise"], message: V.originalPriceNotHigher });
    }
    if (d.warranty.available && !d.warranty.durationMonths) {
      ctx.addIssue({ code: "custom", path: ["warranty", "durationMonths"], message: V.warrantyDurationRequired });
    }
    if (new Set(d.images).size !== d.images.length) ctx.addIssue({ code: "custom", path: ["images"], message: V.invalidOption });
  });
export type SaveDealerProductInput = z.input<typeof saveDealerProductSchema>;

export const dealerProductRefSchema = z.object({ productId: productIdSchema });
export const duplicateDealerProductSchema = z.object({ productId: productIdSchema, newProductId: productIdSchema });
export const archiveDealerProductSchema = z.object({ productId: productIdSchema, reason: optStr(500) });
/** Admin: remove a wrongly added listing (soft delete, kept for the audit trail). */
export const deleteDealerProductSchema = z.object({ productId: productIdSchema, reason: z.string().trim().min(3).max(300) });

export const reviewDealerProductSchema = z
  .object({
    productId: productIdSchema,
    action: z.enum(["approve", "reject", "request_changes"], { error: V.invalidOption }),
    reason: optStr(1000),
    publish: z.boolean().default(true),
  })
  .refine((d) => d.action === "approve" || (d.reason !== null && d.reason.length >= 5), { path: ["reason"], message: V.reasonRequired });

export const dealerProductPublicationSchema = z
  .object({ productId: productIdSchema, publish: z.boolean(), reason: optStr(500) })
  .refine((d) => d.publish || (d.reason !== null && d.reason.length >= 5), { path: ["reason"], message: V.reasonRequired });

export const dealerProductAvailabilitySchema = z.object({ productId: productIdSchema, availability: z.enum(PRODUCT_AVAILABILITY, { error: V.invalidOption }) });

export const PUBLIC_PRODUCT_SORTS = ["latest", "price_asc", "price_desc", "relevant"] as const;
export const listPublicProductsSchema = z.object({
  q: optStr(80),
  category: z.enum(PRODUCT_CATEGORIES).nullish().transform((v) => v ?? null),
  brand: z.enum(PRODUCT_BRANDS).nullish().transform((v) => v ?? null),
  condition: z.enum(PRODUCT_CONDITIONS).nullish().transform((v) => v ?? null),
  minRamGb: optNum(1, 256, true),
  minStorageGb: optNum(16, 16384, true),
  processor: optStr(40),
  minPricePaise: z.number().int().min(0).max(1_000_000_000).nullish().transform((v) => v ?? null),
  maxPricePaise: z.number().int().min(0).max(1_000_000_000).nullish().transform((v) => v ?? null),
  sort: z.enum(PUBLIC_PRODUCT_SORTS).default("latest"),
  page: z.number().int().min(1).max(500).default(1),
  pageSize: z.number().int().min(6).max(48).default(12),
});
export type ListPublicProductsInput = z.input<typeof listPublicProductsSchema>;

export const productSlugSchema = z.object({ slug: z.string().trim().min(3).max(140).regex(/^[a-z0-9-]+$/, V.invalidOption) });

export const recordProductEventSchema = z.object({
  productId: productIdSchema,
  type: z.enum(PRODUCT_EVENT_TYPES),
  /** Random per-browser id kept in localStorage; used only for de-duplication. */
  visitorId: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
});

export const submitProductEnquirySchema = z.object({
  productId: productIdSchema,
  customerName: requiredText(2, 80),
  customerPhone: indianMobileSchema,
  message: requiredText(5, 1000),
  preferredContactMethod: z.enum(CONTACT_METHODS, { error: V.invalidOption }).default("whatsapp"),
  /** Honeypot: real browsers leave it empty. */
  website: z.string().max(200).optional(),
  clientRequestId: requestIdSchema,
});
export type SubmitProductEnquiryInput = z.input<typeof submitProductEnquirySchema>;

export const updateProductEnquirySchema = z
  .object({
    enquiryId: idSchema,
    status: z.enum(PRODUCT_ENQUIRY_STATUSES, { error: V.invalidOption }).optional(),
    note: optStr(1000),
    /** YYYY-MM-DD, or null to clear. */
    followUpDate: dateKeySchema.nullish(),
  })
  .refine((d) => d.status !== undefined || d.note !== null || d.followUpDate !== undefined, { message: V.nothingToUpdate, path: ["_root"] });

/* ---------------------------- staff money entries --------------------------- */

export const recordStaffTransactionSchema = z
  .object({
    type: z.enum(STAFF_TXN_TYPES, { error: V.invalidOption }),
    amountPaise: positivePaiseSchema,
    method: z.enum(PAYMENT_METHODS, { error: V.invalidOption }),
    /** Required for money received from a customer; optional for hand-overs. */
    serviceId: idSchema.optional(),
    /** YYYY-MM-DDTHH:mm in India time; defaults to now. */
    occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, V.invalidDate).optional(),
    note: optionalText(300),
    clientRequestId: requestIdSchema,
  })
  .refine((d) => d.type !== "RECEIVED_FROM_CUSTOMER" || !!d.serviceId, { path: ["serviceId"], message: V.required });

export const reviewStaffTransactionSchema = z
  .object({ transactionId: idSchema, decision: z.enum(["verify", "reject"]), note: optionalText(300) })
  .refine((d) => d.decision === "verify" || (d.note?.length ?? 0) >= 5, { path: ["note"], message: V.reasonRequired });

/* ------------------------------ customer reviews ---------------------------- */

export const submitCustomerReviewSchema = z.object({
  name: requiredText(2, 60),
  rating: z.number({ error: V.required }).int().min(1, V.invalidOption).max(5, V.invalidOption),
  message: requiredText(10, 1000),
  /** Honeypot: people leave it empty. */
  website: z.string().max(200).optional(),
  clientRequestId: requestIdSchema,
});
export const moderateCustomerReviewSchema = z.object({ reviewId: idSchema, status: z.enum(CUSTOMER_REVIEW_STATUSES) });

/* ------------------------------------ blog ---------------------------------- */

export const blogSlugSchema = z.string().trim().min(3).max(90).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, V.invalidOption);
export const saveBlogPostSchema = z.object({
  postId: idSchema.optional(),
  title: requiredText(5, 140),
  slug: blogSlugSchema,
  excerpt: requiredText(20, 300),
  content: requiredText(100, 50_000),
  coverImage: storagePathSchema.nullish().transform((v) => v ?? null),
  coverAlt: optionalText(160),
  category: z.enum(BLOG_CATEGORIES, { error: V.invalidOption }),
  tags: z.array(z.string().trim().toLowerCase().min(2).max(30)).max(10).default([]),
  seoTitle: optionalText(70),
  seoDescription: optionalText(170),
});
export const blogPostRefSchema = z.object({ postId: idSchema });
/* ------------------------- website content workflow ------------------------- */
export const CONTENT_TYPE_VALUES = ["refurbished", "blog", "post", "gallery", "instagram"] as const;
export const contentRefSchema = z.object({ type: z.enum(CONTENT_TYPE_VALUES), id: idSchema });
export const reviewContentSchema = z.object({ type: z.enum(CONTENT_TYPE_VALUES), id: idSchema, decision: z.enum(["approve", "reject"]), note: optionalText(500), publish: z.boolean().optional() });
export const setContentPublishedSchema = z.object({ type: z.enum(CONTENT_TYPE_VALUES), id: idSchema, published: z.boolean() });
export const listContentSchema = z.object({ type: z.enum(CONTENT_TYPE_VALUES).optional(), scope: z.enum(["mine", "pending", "all"]).default("mine") }).prefault({});

export const SITE_POST_CATEGORIES = ["repair_update", "offer", "refurbished", "announcement"] as const;
/** Promotional post (repair update, offer, refurbished promo, workshop announcement). */
export const saveSitePostSchema = z.object({
  postId: idSchema.optional(),
  title: requiredText(3, 120),
  caption: requiredText(3, 2000),
  category: z.enum(SITE_POST_CATEGORIES, { error: V.invalidOption }),
  images: z
    .array(z.string().trim().max(1000).refine((v) => /^posts\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(v) || (isSafeMediaReference(v) && mediaObjectPath(v).startsWith("posts/")), V.invalidOption))
    .max(6)
    .default([]),
  /** Optional schedule: shown on the website from this time (ISO). */
  publishAt: z.string().datetime({ offset: true }).optional(),
  link: z.string().trim().url().max(500).refine((v) => v.startsWith("https://"), "Use an https:// link.").optional(),
});
export const sitePostRefSchema = z.object({ postId: idSchema });

export const setBlogPostStatusSchema = z.object({ postId: idSchema, status: z.enum(BLOG_STATUSES) });

/** Flatten Zod issues into `{ "a.b": ["validation.required"] }`. */
export function toFieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_root";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export { z };

export const refurbishedRefSchema = z.object({ listingId: idSchema });

/* ------------------------- product invoices & sales ------------------------- */

const paiseAmount = z.number().int().min(0, V.invalidAmount).max(1_000_000_000, V.invalidAmount);
const positivePaiseAmount = z.number().int().min(1, "Enter a price greater than ₹0.").max(1_000_000_000, V.invalidAmount);
export const invoiceItemSchema = z
  .object({
    productName: requiredText(1, 120),
    /** Optional so repair/service line items don't fail validation when no brand applies. */
    brand: optionalText(60).transform((v) => v ?? ""),
    model: optionalText(80),
    quantity: z.number().int().min(1, "Quantity must be at least 1").max(999, "Quantity must be 999 or less"),
    unitPricePaise: positivePaiseAmount,
    discountPaise: paiseAmount.optional().default(0),
    /** Service charge, spare part or product (shown on the invoice). */
    itemType: z.enum(["service", "part", "product"]).optional(),
  })
  .refine((i) => (i.discountPaise ?? 0) <= i.quantity * i.unitPricePaise, { message: "Discount can't be more than the item price.", path: ["discountPaise"] });

const invoicePaymentFields = {
  gstRateBps: z.union([z.literal(0), z.literal(500), z.literal(1200), z.literal(1800), z.literal(2800)]).default(0),
  paymentStatus: z.enum(["paid", "partial", "unpaid"], { error: V.invalidOption }),
  /** Amount received (needed for a partial payment). */
  paidPaise: paiseAmount.optional(),
  paymentMethod: z.enum(PAYMENT_METHODS, { error: V.invalidOption }).optional(),
};

export const createInvoiceSchema = z.object({
  customerName: requiredText(2, 80),
  customerPhone: indianMobileSchema,
  customerAddress: optionalText(200),
  /** Laptop / device details, e.g. "Dell Latitude 5490 · SN 7XK2". */
  deviceDetails: optionalText(200),
  /** Payment due date (YYYY-MM-DD); optional. */
  dueDate: dateKeySchema.optional(),
  items: z.array(invoiceItemSchema).min(1, "Add at least one item.").max(50, "Up to 50 items per invoice."),
  ...invoicePaymentFields,
  /** Optional link to a registered repair. */
  serviceId: idSchema.optional(),
  notes: optionalText(500),
  clientRequestId: requestIdSchema,
});

export const updateInvoiceSchema = z.object({
  invoiceId: idSchema,
  customerName: requiredText(2, 80),
  customerPhone: indianMobileSchema,
  customerAddress: optionalText(200),
  /** Laptop / device details, e.g. "Dell Latitude 5490 · SN 7XK2". */
  deviceDetails: optionalText(200),
  /** Payment due date (YYYY-MM-DD); optional. */
  dueDate: dateKeySchema.optional(),
  items: z.array(invoiceItemSchema).min(1, "Add at least one item.").max(50, "Up to 50 items per invoice."),
  ...invoicePaymentFields,
  notes: optionalText(500),
});

export const invoiceRefSchema = z.object({ invoiceId: idSchema });
export const cancelInvoiceSchema = z.object({ invoiceId: idSchema, reason: requiredText(3, 300) });
export const updateInvoicePaymentSchema = z.object({ invoiceId: idSchema, paymentStatus: invoicePaymentFields.paymentStatus, paidPaise: invoicePaymentFields.paidPaise, paymentMethod: invoicePaymentFields.paymentMethod });
/** Add one payment to an invoice (advance, part payment or the final payment at delivery). Never edits earlier entries. */
export const customerSearchSchema = z.object({ q: z.string().trim().min(2, "Type at least 2 letters or 4 digits.").max(60) });
export const customerHistorySchema = z.object({ customerId: idSchema });
export const listCustomersSchema = z.object({ limit: z.number().int().min(1).max(100).default(30), archived: z.boolean().default(false) }).prefault({});
/** Archive (hide, keep everything) or reactivate a customer. */
export const archiveCustomerSchema = z.object({ customerId: idSchema, reason: requiredText(3, 200) });
export const restoreCustomerSchema = z.object({ customerId: idSchema });
/** Permanent delete — only for a customer with no repairs, bookings, invoices, payments or account. */
export const deleteCustomerSchema = z.object({ customerId: idSchema, reason: requiredText(3, 200) });
/** Add a customer from the Customers page. The mobile number is the unique key (no duplicates). */
export const createCustomerSchema = z.object({ name: requiredText(2, 80), phone: indianMobileSchema, email: emailSchema.optional(), notes: optionalText(500) });
/** Edit a customer. Leaving email/notes out keeps them; sending null clears them. Changing the mobile number is admin-only. */
export const updateCustomerSchema = z.object({ customerId: idSchema, name: requiredText(2, 80), email: emailSchema.nullable().optional(), notes: optionalText(500).nullable(), phone: indianMobileSchema.optional() });

export const recordInvoicePaymentSchema = z.object({
  invoiceId: idSchema,
  amountPaise: z.number().int().min(100, V.invalidAmount).max(1_000_000_000, V.invalidAmount),
  paymentMethod: z.enum(PAYMENT_METHODS, { error: V.invalidOption }),
  note: optionalText(200),
  clientRequestId: requestIdSchema,
});
export const listInvoicesSchema = z.object({ limit: z.number().int().min(1).max(500).default(200) }).prefault({});

export const recordRefurbishedSaleSchema = z.object({
  listingId: idSchema,
  customerName: requiredText(2, 80),
  customerPhone: indianMobileSchema,
  /** Price before the sale discount (pre-filled with the listing's price after its discount). */
  sellingPricePaise: z.number().int().min(100, V.invalidAmount).max(100_000_000, V.invalidAmount),
  discountPaise: paiseAmount.optional().default(0),
  ...invoicePaymentFields,
  notes: optionalText(500),
  clientRequestId: requestIdSchema,
}).refine((v) => (v.discountPaise ?? 0) < v.sellingPricePaise, { message: "Discount must be less than the selling price.", path: ["discountPaise"] });
export const cancelRefurbishedSaleSchema = z.object({ saleId: idSchema, reason: requiredText(3, 300) });
