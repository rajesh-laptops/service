/**
 * @lsc/constants — enumerations shared by the web app, server core, Cloud Functions and
 * (via documented contracts) the Android client. Values are persisted in Firestore:
 * NEVER rename an existing value; only append.
 */

export const APP_NAME = "Rajesh Laptop Repairs";

/* ----------------------------------- roles ----------------------------------- */

export const USER_ROLES = ["admin", "staff", "dealer", "customer"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ACCOUNT_STATUSES = ["invited", "active", "suspended", "deactivated"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const STAFF_DESIGNATIONS = ["technician", "senior_technician", "front_desk", "manager"] as const;
export type StaffDesignation = (typeof STAFF_DESIGNATIONS)[number];

/**
 * Every staff member always has full invoice work (create, view, edit, payments incl. partial
 * payments, download/print/share) — no admin grant needed. Cancelling invoices and refunds stay admin-only.
 */
export const STAFF_ALWAYS_PERMISSIONS = ["invoices.view", "invoices.create", "payments.view", "payments.create"] as const;

export const PERMISSIONS = [
  "dashboard.view",
  "bookings.view",
  "bookings.create",
  "bookings.update",
  "services.view",
  "services.viewAll",
  "services.create",
  "services.update",
  "services.assign",
  "diagnosis.create",
  "estimates.create",
  "estimates.approve",
  "payments.view",
  "payments.create",
  "payments.refund",
  "invoices.view",
  "invoices.create",
  "sales.view",
  "sales.create",
  "inventory.view",
  "inventory.manage",
  "customers.view",
  "customers.manage",
  "staff.view",
  "staff.manage",
  "dealers.view",
  "dealers.manage",
  "attendance.manage",
  "whatsapp.view",
  "whatsapp.send",
  "whatsapp.manage",
  "reports.view",
  "settings.manage",
  "users.manage",
  "audit.view",
  /** Create website content drafts (refurbished laptops, blogs, posts, gallery, Instagram) and submit them. */
  "content.create",
  /** Manager: approve, publish, unpublish and archive website content. */
  "content.publish",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Default permissions granted to new staff accounts (Admin can change per user). */
export const DEFAULT_STAFF_PERMISSIONS: readonly Permission[] = [
  "dashboard.view",
  "bookings.view",
  "services.view",
  "services.create",
  "services.update",
  "diagnosis.create",
  "estimates.create",
  "inventory.view",
  "customers.view",
  "whatsapp.view",
];

export const INVITATION_STATUSES = ["pending", "accepted", "expired", "revoked"] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const INVITATION_ROLES = ["staff", "dealer"] as const;
export type InvitationRole = (typeof INVITATION_ROLES)[number];

export const DEALER_PERMISSIONS = [
  "dealer.submissions.create",
  "dealer.orders.create",
  "dealer.catalogue.view",
  "dealer.inventory.view",
  "dealer.invoices.view",
] as const;
export type DealerPermission = (typeof DEALER_PERMISSIONS)[number];

/** Default permissions granted to new dealer accounts (Admin can change per invitation/dealer). */
export const DEFAULT_DEALER_PERMISSIONS: readonly DealerPermission[] = [
  "dealer.submissions.create",
  "dealer.orders.create",
  "dealer.catalogue.view",
  "dealer.inventory.view",
  "dealer.invoices.view",
];

/* --------------------------------- locales ----------------------------------- */

export const SUPPORTED_LOCALES = ["en", "te", "hi"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export const DEFAULT_TIMEZONE = "Asia/Kolkata";
export const DEFAULT_CURRENCY = "INR";
export const DEFAULT_COUNTRY_CODE = "+91";

/* --------------------------------- bookings ---------------------------------- */

export const BOOKING_STATUSES = [
  "NEW",
  "CONFIRMED",
  "RESCHEDULE_REQUESTED",
  "RESCHEDULED",
  "CUSTOMER_CANCELLED",
  "REJECTED",
  "CONVERTED_TO_SERVICE",
  "COMPLETED",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PROBLEM_CATEGORIES = [
  "not_turning_on",
  "display",
  "battery",
  "charging",
  "keyboard",
  "touchpad",
  "motherboard",
  "overheating",
  "slow_performance",
  "software",
  "data_recovery",
  "water_damage",
  "physical_damage",
  "other",
] as const;
export type ProblemCategory = (typeof PROBLEM_CATEGORIES)[number];

/**
 * Professional problem list for registration forms (multi-select). Each problem maps to the broader
 * PROBLEM_CATEGORY used by reports. Labels are the wording shown to staff and in customer messages.
 */
export const PROBLEM_GROUPS = [
  { key: "power", label: "Power & Motherboard", items: [
    { key: "not_turning_on", label: "Laptop Not Turning On", category: "not_turning_on" },
    { key: "no_power", label: "No Power", category: "not_turning_on" },
    { key: "motherboard_issue", label: "Motherboard Issue", category: "motherboard" },
    { key: "chip_level_repair", label: "Chip-Level Repair", category: "motherboard" },
    { key: "short_circuit", label: "Short Circuit", category: "motherboard" },
    { key: "bios_issue", label: "BIOS Issue", category: "motherboard" },
  ] },
  { key: "display", label: "Display", items: [
    { key: "no_display", label: "No Display", category: "display" },
    { key: "broken_screen", label: "Broken Screen", category: "display" },
    { key: "flickering_display", label: "Flickering Display", category: "display" },
    { key: "display_lines", label: "Display Lines", category: "display" },
    { key: "backlight_issue", label: "Backlight Issue", category: "display" },
  ] },
  { key: "charging", label: "Charging & Battery", items: [
    { key: "not_charging", label: "Not Charging", category: "charging" },
    { key: "battery_not_working", label: "Battery Not Working", category: "battery" },
    { key: "charging_port_issue", label: "Charging Port Issue", category: "charging" },
    { key: "dc_jack_damaged", label: "DC Jack Damaged", category: "charging" },
    { key: "adapter_issue", label: "Adapter Issue", category: "charging" },
  ] },
  { key: "keyboard", label: "Keyboard & Touchpad", items: [
    { key: "keyboard_not_working", label: "Keyboard Not Working", category: "keyboard" },
    { key: "some_keys_not_working", label: "Some Keys Not Working", category: "keyboard" },
    { key: "touchpad_issue", label: "Touchpad Issue", category: "touchpad" },
  ] },
  { key: "cooling", label: "Cooling & Performance", items: [
    { key: "overheating", label: "Overheating", category: "overheating" },
    { key: "fan_noise", label: "Fan Noise", category: "overheating" },
    { key: "fan_not_working", label: "Fan Not Working", category: "overheating" },
    { key: "slow_performance", label: "Slow Performance", category: "slow_performance" },
    { key: "hanging_issue", label: "Hanging Issue", category: "slow_performance" },
  ] },
  { key: "storage", label: "Storage & Memory", items: [
    { key: "ssd_upgrade", label: "SSD Upgrade", category: "slow_performance" },
    { key: "hdd_issue", label: "HDD Issue", category: "data_recovery" },
    { key: "ram_upgrade", label: "RAM Upgrade", category: "slow_performance" },
    { key: "storage_not_detected", label: "Storage Not Detected", category: "data_recovery" },
  ] },
  { key: "body", label: "Body & Hinges", items: [
    { key: "hinge_damage", label: "Hinge Damage", category: "physical_damage" },
    { key: "body_damage", label: "Body Damage", category: "physical_damage" },
    { key: "screen_frame_damage", label: "Screen Frame Damage", category: "physical_damage" },
  ] },
  { key: "software", label: "Software", items: [
    { key: "windows_installation", label: "Windows Installation", category: "software" },
    { key: "os_issue", label: "Operating System Issue", category: "software" },
    { key: "driver_issue", label: "Driver Issue", category: "software" },
    { key: "virus_removal", label: "Virus Removal", category: "software" },
    { key: "data_recovery", label: "Data Recovery", category: "data_recovery" },
  ] },
] as const satisfies readonly { key: string; label: string; items: readonly { key: string; label: string; category: ProblemCategory }[] }[];

export type ProblemKey = (typeof PROBLEM_GROUPS)[number]["items"][number]["key"];
export const PROBLEM_KEYS = PROBLEM_GROUPS.flatMap((g) => g.items.map((i) => i.key)) as unknown as readonly [ProblemKey, ...ProblemKey[]];
const PROBLEM_INDEX = new Map<string, { label: string; category: ProblemCategory; group: string }>(
  PROBLEM_GROUPS.flatMap((g) => g.items.map((i) => [i.key, { label: i.label, category: i.category, group: g.label }] as const)),
);
/** English label of a problem key (unknown keys are returned as-is). */
export function problemLabel(key: string): string {
  return PROBLEM_INDEX.get(key)?.label ?? key;
}
export function problemCategoryOf(key: string): ProblemCategory | null {
  return PROBLEM_INDEX.get(key)?.category ?? null;
}
/** "No Display, Not Charging — screen cracked on left" (selected problems, then the free text). */
export function problemSummary(problems: readonly string[] | null | undefined, description?: string | null): string {
  const labels = (problems ?? []).map(problemLabel);
  const text = description?.trim() ?? "";
  if (labels.length && text) return `${labels.join(", ")} — ${text}`;
  return labels.length ? labels.join(", ") : text;
}

export const TIME_SLOTS = ["10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00", "18:00"] as const;
export type TimeSlot = (typeof TIME_SLOTS)[number];

export const REFURBISHED_GRADES = ["A", "B", "C"] as const;
export type RefurbishedGrade = (typeof REFURBISHED_GRADES)[number];
export const REFURBISHED_STATUSES = ["available", "reserved", "sold", "hidden"] as const;
export type RefurbishedStatus = (typeof REFURBISHED_STATUSES)[number];

export const SERVICE_TYPES = ["drop_off", "express_bench", "pickup_request"] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const MEDIA_ITEM_TYPES = ["instagram", "photo", "video"] as const;
export type MediaItemType = (typeof MEDIA_ITEM_TYPES)[number];

export const EXPENSE_CATEGORIES = ["parts_purchase", "rent", "utilities", "salary", "tools", "marketing", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const LAPTOP_BRANDS = ["Acer", "Apple", "Asus", "Dell", "HP", "Lenovo", "MSI", "Samsung", "Microsoft", "Avita", "Infinix", "Other"] as const;

/* --------------------------------- services ---------------------------------- */

export const SERVICE_STATUSES = [
  "SERVICE_CREATED",
  "LAPTOP_RECEIVED",
  "INTAKE_COMPLETED",
  "ASSIGNED_TO_TECHNICIAN",
  "DIAGNOSIS_PENDING",
  "DIAGNOSIS_IN_PROGRESS",
  "DIAGNOSIS_COMPLETED",
  "ESTIMATE_PREPARED",
  "AWAITING_CUSTOMER_APPROVAL",
  "APPROVED",
  "REJECTED",
  "REPAIR_PENDING",
  "REPAIR_IN_PROGRESS",
  "PARTS_REQUIRED",
  "PARTS_ORDERED",
  "PARTS_RECEIVED",
  "REPAIR_COMPLETED",
  "QUALITY_TESTING",
  "TESTING_FAILED",
  "TESTING_PASSED",
  "READY_FOR_COLLECTION",
  "PAYMENT_PENDING",
  "PARTIALLY_PAID",
  "PAID",
  "DELIVERED",
  "WARRANTY_ACTIVE",
  "CLOSED",
  "ON_HOLD",
  "CANCELLED",
  "REOPENED",
] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const SERVICE_SOURCES = ["booking", "walk_in", "dealer"] as const;
export type ServiceSource = (typeof SERVICE_SOURCES)[number];

export const TIMELINE_VISIBILITY = ["customer", "internal"] as const;
export type TimelineVisibility = (typeof TIMELINE_VISIBILITY)[number];

/* --------------------------------- dealers ----------------------------------- */

export const SUBMISSION_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "NEEDS_INFORMATION",
  "ACCEPTED",
  "REJECTED",
  "CONVERTED_TO_SERVICE",
  "CANCELLED",
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const DEALER_TXN_TYPES = ["CHARGE", "PAYMENT", "SETTLEMENT", "ADJUSTMENT", "REFUND"] as const;
export type DealerTxnType = (typeof DEALER_TXN_TYPES)[number];

export const DEALER_ORDER_STATUSES = [
  "REQUESTED",
  "QUOTED",
  "APPROVED",
  "CONFIRMED",
  "DISPATCHED",
  "DELIVERED",
  "REJECTED",
  "CANCELLED",
] as const;
export type DealerOrderStatus = (typeof DEALER_ORDER_STATUSES)[number];

export const DEALER_ORDER_KINDS = ["refurbished", "inventory_part", "custom_request"] as const;
export type DealerOrderKind = (typeof DEALER_ORDER_KINDS)[number];

/* --------------------------- dealer laptop sales ----------------------------- */
// Module A (sales & promotion) is a catalogue + enquiry platform ONLY: no carts, orders,
// reservations or payments. It is completely separate from repair records.

export const PRODUCT_CATEGORIES = ["new", "second_hand", "refurbished"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
/** URL segment for each category on the public catalogue (/laptops/<segment>). */
export const PRODUCT_CATEGORY_SLUGS: Record<ProductCategory, string> = { new: "new", second_hand: "second-hand", refurbished: "refurbished" };

export const PRODUCT_BRANDS = ["dell", "hp", "lenovo", "asus", "acer", "apple", "msi", "other"] as const;
export type ProductBrand = (typeof PRODUCT_BRANDS)[number];

export const PRODUCT_CONDITIONS = ["brand_new", "like_new", "excellent", "good", "fair", "refurbished"] as const;
export type ProductCondition = (typeof PRODUCT_CONDITIONS)[number];

/** Review state. A listing is public only when APPROVED + published + available. */
export const PRODUCT_APPROVAL_STATUSES = ["DRAFT", "PENDING_APPROVAL", "CHANGES_REQUESTED", "APPROVED", "REJECTED", "ARCHIVED"] as const;
export type ProductApprovalStatus = (typeof PRODUCT_APPROVAL_STATUSES)[number];

export const PRODUCT_PUBLICATION_STATUSES = ["unpublished", "published"] as const;
export type ProductPublicationStatus = (typeof PRODUCT_PUBLICATION_STATUSES)[number];

export const PRODUCT_AVAILABILITY = ["available", "sold", "unavailable"] as const;
export type ProductAvailability = (typeof PRODUCT_AVAILABILITY)[number];

export const PRODUCT_STORAGE_TYPES = ["ssd", "hdd", "ssd_hdd", "emmc"] as const;
export type ProductStorageType = (typeof PRODUCT_STORAGE_TYPES)[number];

export const PRODUCT_ENQUIRY_STATUSES = ["NEW", "CONTACTED", "INTERESTED", "CONVERTED", "NOT_INTERESTED", "CLOSED"] as const;
export type ProductEnquiryStatus = (typeof PRODUCT_ENQUIRY_STATUSES)[number];

export const CONTACT_METHODS = ["call", "whatsapp"] as const;
export type ContactMethod = (typeof CONTACT_METHODS)[number];

/** Public interaction events (deduplicated per visitor per product per day). */
export const PRODUCT_EVENT_TYPES = ["view", "whatsapp_click", "call_click"] as const;
export type ProductEventType = (typeof PRODUCT_EVENT_TYPES)[number];

export const MAX_PRODUCT_IMAGES = 10;
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
export const PRODUCT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/* ------------------------------ staff money entries ------------------------- */
// Cash/UPI a staff member reports handling. Never a confirmed business payment until an admin
// verifies it; customer payments are still recorded through the normal payment flow.
export const STAFF_TXN_TYPES = ["RECEIVED_FROM_CUSTOMER", "HANDED_TO_SHOP"] as const;
export type StaffTxnType = (typeof STAFF_TXN_TYPES)[number];
export const STAFF_TXN_STATUSES = ["PENDING", "VERIFIED", "REJECTED"] as const;
export type StaffTxnStatus = (typeof STAFF_TXN_STATUSES)[number];

/* --------------------------- website: reviews & blog ------------------------- */
export const CUSTOMER_REVIEW_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type CustomerReviewStatus = (typeof CUSTOMER_REVIEW_STATUSES)[number];

export const BLOG_CATEGORIES = ["repair_tips", "maintenance", "common_problems", "buying_guides", "windows_troubleshooting", "upgrades", "heating", "data_protection"] as const;
export type BlogCategory = (typeof BLOG_CATEGORIES)[number];
export const BLOG_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type BlogStatus = (typeof BLOG_STATUSES)[number];

/* ------------------------------ estimates/payments --------------------------- */

export const ESTIMATE_STATUSES = ["PUBLISHED", "APPROVED", "REJECTED", "SUPERSEDED", "EXPIRED"] as const;
export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];

export const ESTIMATE_LINE_TYPES = ["part", "labour", "other"] as const;
export type EstimateLineType = (typeof ESTIMATE_LINE_TYPES)[number];

export const PAYMENT_METHODS = ["cash", "upi", "bank_transfer", "card", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_TYPES = ["PAYMENT", "REFUND", "REVERSAL"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

/* --------------------------------- inventory --------------------------------- */

export const INVENTORY_TXN_TYPES = ["STOCK_IN", "STOCK_OUT", "RESERVE", "RELEASE", "CONSUME", "DAMAGED", "RETURN", "ADJUST"] as const;
export type InventoryTxnType = (typeof INVENTORY_TXN_TYPES)[number];

export const INVENTORY_CATEGORIES = ["display", "battery", "keyboard", "charger", "motherboard", "storage", "memory", "hinge", "fan", "body", "cable", "other"] as const;

/* ------------------------------ customer consent ----------------------------- */

export const CONSENT_STATUSES = ["granted", "revoked", "unknown"] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

export const NOTIFICATION_CHANNELS = ["whatsapp", "in_app", "email", "push"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];


/* --------------------------------- ids --------------------------------------- */

export const ID_KINDS = ["booking", "service", "dealer", "submission", "invoice", "payment", "estimate", "customer", "part"] as const;
export type IdKind = (typeof ID_KINDS)[number];

export const DEFAULT_ID_PREFIXES: Record<IdKind, string> = {
  booking: "BK",
  service: "VAR",
  dealer: "DLR",
  submission: "DL",
  invoice: "INV",
  payment: "PAY",
  estimate: "EST",
  customer: "CUS",
  part: "PRT",
};

/* --------------------------------- collections ------------------------------- */

export const COLLECTIONS = {
  users: "users",
  customerProfiles: "customerProfiles",
  staffProfiles: "staffProfiles",
  dealerProfiles: "dealerProfiles",
  bookings: "bookings",
  serviceJobs: "serviceJobs",
  serviceIntake: "serviceIntake",
  serviceTimeline: "timeline", // sub-collection of serviceJobs/{id}
  serviceInternal: "internalNotes", // sub-collection of serviceJobs/{id}
  diagnoses: "diagnoses",
  estimates: "estimates",
  estimateApprovals: "estimateApprovals",
  estimateApprovalTokens: "estimateApprovalTokens",
  repairIds: "repairIds",
  dealerSubmissions: "dealerSubmissions",
  dealerTransactions: "dealerTransactions",
  dealerOrders: "dealerOrders",
  payments: "payments",
  invoices: "invoices",
  inventoryItems: "inventoryItems",
  inventoryTransactions: "inventoryTransactions",
  suppliers: "suppliers",
  partsUsage: "partsUsage",
  attendance: "attendance",
  leaveRequests: "leaveRequests",
  lateRequests: "lateRequests",
  notifications: "notifications",
  auditLogs: "auditLogs",
  securityEvents: "securityEvents",
  invitations: "invitations",
  businessSettings: "businessSettings",
  idCounters: "idCounters",
  dashboardAggregates: "dashboardAggregates",
  idempotencyKeys: "idempotencyKeys",
  refurbishedListings: "refurbishedListings",
  googleReviews: "googleReviews",
  reviewSync: "reviewSync",
  mediaItems: "mediaItems",
  expenses: "expenses",
  rateLimits: "rateLimits",
  dealerProducts: "dealerProducts",
  /** Sub-collection of dealerProducts/{id}: dealer-visible status history. */
  productHistory: "history",
  productEnquiries: "productEnquiries",
  /** Sub-collection of productEnquiries/{id}: status changes and internal notes. */
  enquiryHistory: "history",
  productEvents: "productEvents",
  staffTransactions: "staffTransactions",
  customerReviews: "customerReviews",
  blogPosts: "blogPosts",
} as const;
export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

export const SETTINGS_DOC = "main";
export const AGGREGATE_DOC = "summary";

export const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;
export const DEFAULT_PAGE_SIZE = 10;

/** Upload constraints, mirrored in storage.rules. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

export * from "./brand-icons";
export * from "./profile-design";
