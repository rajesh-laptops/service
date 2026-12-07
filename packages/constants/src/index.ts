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
export const BLOG_STATUSES = ["DRAFT", "PUBLISHED"] as const;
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

/* --------------------------------- whatsapp ---------------------------------- */

export const WHATSAPP_MESSAGE_STATUSES = ["queued", "sent", "delivered", "read", "failed", "received"] as const;
export type WhatsAppMessageStatus = (typeof WHATSAPP_MESSAGE_STATUSES)[number];

export const WHATSAPP_TEMPLATE_CATEGORIES = ["UTILITY", "MARKETING", "AUTHENTICATION"] as const;
export type WhatsAppTemplateCategory = (typeof WHATSAPP_TEMPLATE_CATEGORIES)[number];

export const TEMPLATE_APPROVAL_STATUSES = ["NOT_SUBMITTED", "PENDING", "APPROVED", "REJECTED", "PAUSED", "DISABLED"] as const;
export type TemplateApprovalStatus = (typeof TEMPLATE_APPROVAL_STATUSES)[number];

export const CONSENT_STATUSES = ["granted", "revoked", "unknown"] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

export const DEFAULT_GRAPH_API_VERSION = "v21.0";
/** Meta's customer-service window for free-form messages after the customer's last inbound message. */
export const WHATSAPP_SERVICE_WINDOW_HOURS = 24;

/** Business events that can trigger customer notifications (each individually configurable). */
export const NOTIFICATION_EVENTS = [
  "booking_received",
  "booking_confirmed",
  "booking_rescheduled",
  "laptop_received",
  "service_id_generated",
  "technician_assigned",
  "diagnosis_completed",
  "estimate_sent",
  "estimate_approval_required",
  "estimate_approved",
  "estimate_rejected",
  "repair_started",
  "repair_progress_update",
  "parts_required",
  "parts_delayed",
  "repair_completed",
  "testing_started",
  "testing_passed",
  "ready_for_collection",
  "payment_received",
  "invoice_generated",
  "laptop_delivered",
  "warranty_information",
  "estimated_delivery_updated",
  "staff_invitation",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const NOTIFICATION_CHANNELS = ["whatsapp", "in_app", "email", "push"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_JOB_STATUSES = ["PENDING", "PROCESSING", "SENT", "FAILED", "SKIPPED"] as const;
export type NotificationJobStatus = (typeof NOTIFICATION_JOB_STATUSES)[number];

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
  whatsappConversations: "whatsappConversations",
  whatsappMessages: "whatsappMessages",
  whatsappTemplates: "whatsappTemplates",
  whatsappWebhookEvents: "whatsappWebhookEvents",
  notificationJobs: "notificationJobs",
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
