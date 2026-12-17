/**
 * @lsc/shared-types — Firestore document and API contracts.
 * Timestamps are Firestore Timestamps (client or admin SDK) — both satisfy `TimestampLike`.
 * Money is integer paise (`Paise`). Document ids are Firestore ids; human-readable business
 * numbers (BK-2026-000125 …) live in `code` fields.
 */
import type {
  AccountStatus,
  BookingStatus,
  ConsentStatus,
  DealerOrderKind,
  DealerOrderStatus,
  DealerPermission,
  DealerTxnType,
  EstimateLineType,
  EstimateStatus,
  ExpenseCategory,
  InventoryTxnType,
  InvitationRole,
  InvitationStatus,
  Locale,
  MediaItemType,
  NotificationChannel,
  PaymentMethod,
  PaymentType,
  RefurbishedGrade,
  RefurbishedStatus,
  Permission,
  ProblemCategory,
  ServiceSource,
  ServiceStatus,
  ServiceType,
  StaffDesignation,
  SubmissionStatus,
  TimelineVisibility,
  UserRole,
  ContactMethod,
  ProductApprovalStatus,
  ProductAvailability,
  ProductBrand,
  ProductCategory,
  ProductCondition,
  ProductEnquiryStatus,
  ProductPublicationStatus,
  ProductStorageType,
  BlogCategory,
  BlogStatus,
  CustomerReviewStatus,
  StaffTxnStatus,
  StaffTxnType,
} from "@lsc/constants";

export interface TimestampLike {
  toMillis(): number;
  toDate(): Date;
}
export type Paise = number;

export interface Audited {
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
  createdBy?: string | null;
  updatedBy?: string | null;
}

export interface Actor {
  uid: string;
  name: string;
  role: UserRole | "system" | "public";
}

/* --------------------------------- users ------------------------------------ */

export type DeliveryChannelStatus = "pending" | "queued" | "sent" | "delivered" | "failed" | "not_configured" | "skipped";

/** Non-secret invitation status stored on user/staff profiles for Admin visibility. Never contains raw tokens. */
export interface InvitationSummary {
  status: "pending" | "accepted" | "expired" | "revoked";
  createdAt: TimestampLike;
  expiresAt: TimestampLike;
  acceptedAt?: TimestampLike | null;
  revokedAt?: TimestampLike | null;
  whatsappStatus?: DeliveryChannelStatus;
  emailStatus?: DeliveryChannelStatus;
  deliveryNote?: string | null;
}

export interface UserDoc extends Audited {
  uid: string;
  role: UserRole;
  status: AccountStatus;
  displayName: string;
  email: string | null;
  phone: string | null;
  permissions: Permission[];
  dealerPermissions?: DealerPermission[];
  preferredLocale: Locale;
  customerId?: string | null;
  dealerId?: string | null;
  designation?: StaffDesignation | null;
  department?: string | null;
  employeeId?: string | null;
  joiningDate?: string | null;
  invitationNote?: string | null;
  invitationSummary?: InvitationSummary | null;
  lastLoginAt?: TimestampLike | null;
  deletedAt?: TimestampLike | null;
  deletedBy?: string | null;
}

export interface CustomerProfile extends Audited {
  id: string;
  code: string;
  name: string;
  phone: string;
  email: string | null;
  uid: string | null;
  preferredLocale: Locale;
  whatsapp: { consent: ConsentStatus; optedOut: boolean; source: string | null; updatedAt: TimestampLike | null };
  stats: { bookings: number; services: number; totalPaidPaise: Paise };
  notes?: string | null;
  /** Archived customers are hidden from lists and search but keep all their history. */
  archived?: boolean;
  archivedReason?: string | null;
}

export interface StaffProfile extends Audited {
  id: string; // = uid
  name: string;
  email: string;
  phone: string | null;
  designation: StaffDesignation;
  department?: string | null;
  employeeId?: string | null;
  joiningDate?: string | null;
  invitationNote?: string | null;
  invitationSummary?: InvitationSummary | null;
  status: AccountStatus;
  activeJobs: number;
  /** Set by the technician; "away" excludes them from automatic assignment. */
  availability?: "available" | "away";
  lastAssignedAt?: TimestampLike | null;
}

export interface DealerProfile extends Audited {
  id: string;
  code: string;
  uid: string | null;
  businessName: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  businessType: "retail_shop" | "service_center" | "corporate" | "other";
  status: AccountStatus;
  discountBps: number;
  dealerPermissions?: DealerPermission[];
  notes: string | null;
  /** Derived from dealerTransactions inside the same transaction; never edited directly. */
  balancePaise: Paise;
  totalSubmissions: number;
}

/* ------------------------------- invitations -------------------------------- */

export interface DealerInviteConfig {
  businessName: string;
  ownerName: string;
  phone: string | null;
  address: string | null;
  city: string | null;
  businessType: "retail_shop" | "service_center" | "corporate" | "other";
  discountBps: number;
  dealerPermissions: DealerPermission[];
  notes: string | null;
}

export interface InvitationDoc {
  /** SHA-256 hex digest of the raw invitation token (never plaintext). */
  id: string;
  tokenHash: string;
  role: InvitationRole;
  status: "pending" | "accepted" | "revoked";
  email: string;
  displayName: string;
  phone: string | null;
  designation: StaffDesignation | null;
  permissions: Permission[];
  dealerConfig: DealerInviteConfig | null;
  notes: string | null;
  /** Legacy pre-created account invitations (uid already created by admin). */
  uid: string | null;
  isLegacyPrecreated?: boolean;
  /** Compatibility boolean with legacy code. */
  used: boolean;
  usedAt: TimestampLike | null;
  expiresAt: TimestampLike;
  createdAt: TimestampLike;
  createdBy: string;
  createdByName: string;
  acceptedAt: TimestampLike | null;
  acceptedByUid: string | null;
  acceptedByEmail: string | null;
  acceptedByName: string | null;
  revokedAt: TimestampLike | null;
  revokedBy: string | null;
  revokedByName: string | null;
  revokeReason: string | null;
  regeneratedFromId: string | null;
}

export interface PublicInvitationView {
  status: InvitationStatus | "invalid";
  role: InvitationRole | null;
  email: string | null;
  displayName: string | null;
  businessName: string | null;
  designation: StaffDesignation | null;
  expiresAt: string | null;
  acceptedAt: string | null;
  revokedAt: string | null;
  isLegacyPrecreated: boolean;
}

export interface AdminInvitationListItem {
  id: string;
  role: InvitationRole;
  status: InvitationStatus;
  email: string;
  displayName: string;
  phone: string | null;
  designation: StaffDesignation | null;
  permissions: Permission[];
  businessName: string | null;
  businessType: DealerInviteConfig["businessType"] | null;
  discountBps: number | null;
  dealerPermissions: DealerPermission[];
  notes: string | null;
  createdAt: string;
  createdByName: string;
  expiresAt: string;
  acceptedAt: string | null;
  acceptedByUid: string | null;
  acceptedByEmail: string | null;
  acceptedByName: string | null;
  revokedAt: string | null;
  revokedByName: string | null;
  revokeReason: string | null;
  isLegacyPrecreated: boolean;
}

/* -------------------------------- bookings ---------------------------------- */

export interface LaptopInfo {
  brand: string;
  model: string;
  serialNumber: string | null;
}

export interface BookingDoc extends Audited {
  id: string;
  code: string;
  /** Unpredictable customer-facing Repair ID used for tracking without OTP/account. */
  repairId?: string | null;
  serviceType?: ServiceType | null;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  laptop: LaptopInfo;
  problemCategory: ProblemCategory;
  description: string;
  preferredDate: string;
  preferredSlot: string;
  preferredLocale: Locale;
  whatsappConsent: boolean;
  notes: string | null;
  images: string[];
  status: BookingStatus;
  assignedStaffId: string | null;
  serviceId: string | null;
  serviceCode: string | null;
  cancellationReason: string | null;
}

/* -------------------------------- services ---------------------------------- */

export interface ServiceJobDoc extends Audited {
  id: string;
  code: string;
  /** Unpredictable customer-facing Repair ID (e.g. RLR-7K4M-9P2X) for secure tracking without OTP. */
  repairId?: string | null;
  /** Earlier Repair IDs (after an authorised change); tracking still accepts them. */
  previousRepairIds?: string[];
  /** Shop's own laptop identifier / asset tag (unique). */
  laptopId?: string | null;
  /** Live count of laptop photos on this repair. */
  photoCount?: number;
  source: { type: ServiceSource; refId: string | null; refCode: string | null };
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  dealerId: string | null;
  dealerName: string | null;
  laptop: LaptopInfo;
  problemCategory: ProblemCategory;
  problemDescription: string;
  /** Optional estimated amount quoted at the counter (paise). The approved estimate, when present, takes over. */
  estimatedAmountPaise?: Paise | null;
  /** Problems picked from the problem list (keys of PROBLEM_GROUPS). */
  problems?: string[];
  /** Soft delete by an admin (record kept for audit, hidden everywhere). */
  deleted?: boolean;
  lastWhatsAppOpenedAt?: TimestampLike | null;
  lastWhatsAppTemplate?: string | null;
  preferredLocale: Locale;
  /** Agreed dealer price for dealer-sourced jobs (billed to the dealer ledger). */
  dealerPricePaise: Paise | null;
  latestDiagnosisId?: string | null;
  collectedBy?: string | null;
  status: ServiceStatus;
  holdFromStatus: ServiceStatus | null;
  assignedTechnicianId: string | null;
  assignedTechnicianName: string | null;
  intakeCompleted: boolean;
  receivedAt: TimestampLike | null;
  currentEstimateId: string | null;
  approvedEstimateId: string | null;
  approvedEstimateVersion: number | null;
  repairDeclined: boolean;
  testingPassed: boolean;
  finance: { chargesTotalPaise: Paise; netPaidPaise: Paise; invoiceId: string | null; invoiceCode: string | null };
  warranty: { days: number; until: TimestampLike | null } | null;
  deliveredAt: TimestampLike | null;
  readyAt: TimestampLike | null;
  estimatedDeliveryAt?: TimestampLike | null;
  lastStatusAt: TimestampLike;
}

export interface TimelineEvent {
  id: string;
  serviceId: string;
  customerId: string;
  dealerId: string | null;
  type: "status" | "note" | "repair_update" | "diagnosis" | "estimate" | "approval" | "payment" | "parts" | "testing" | "intake" | "assignment" | "invoice" | "delivery" | "eta";
  fromStatus: ServiceStatus | null;
  toStatus: ServiceStatus | null;
  message: string;
  visibility: TimelineVisibility;
  attachments: string[];
  actor: Actor;
  at: TimestampLike;
}

export interface IntakeDoc extends Audited {
  serviceId: string;
  customerId: string;
  deviceCondition: string;
  screenCondition: string;
  bodyCondition: string;
  keyboardCondition: string;
  powerCondition: string;
  visibleDamage: string | null;
  waterDamageIndicators: boolean;
  chargerReceived: boolean;
  bagReceived: boolean;
  otherAccessories: string | null;
  customerReportedIssue: string;
  photos: string[];
  customerAcknowledged: boolean;
  receivedBy: string;
  receivedAt: TimestampLike;
}

export interface DiagnosisDoc extends Audited {
  id: string;
  serviceId: string;
  customerId: string;
  inspectionFindings: string;
  rootCause: string;
  recommendedRepair: string;
  partsRequired: string[];
  estimatedLabourPaise: Paise;
  estimatedHours: number;
  riskNotes: string | null;
  attachments: string[];
  technicianId: string;
  technicianName: string;
}

export interface EstimateLine {
  type: EstimateLineType;
  description: string;
  quantity: number;
  unitPricePaise: Paise;
  inventoryItemId?: string | null;
}

export interface EstimateDoc extends Audited {
  id: string;
  code: string;
  serviceId: string;
  serviceCode: string;
  customerId: string;
  dealerId: string | null;
  version: number;
  previousEstimateId: string | null;
  lines: EstimateLine[];
  subtotalPaise: Paise;
  discountPaise: Paise;
  taxRateBps: number;
  taxPaise: Paise;
  totalPaise: Paise;
  currency: "INR";
  validUntil: string;
  notes: string | null;
  status: EstimateStatus;
  decision: { decision: "approve" | "reject"; by: Actor; at: TimestampLike; channel: string; note: string | null } | null;
  activeApprovalTokenHash?: string | null;
  approvalTokenExpiresAt?: TimestampLike | null;
}

/** Server-only hashed, expiring, revocable, single-use token authorizing a customer estimate decision. */
export interface EstimateApprovalTokenDoc {
  tokenHash: string;
  serviceId: string;
  repairId: string;
  estimateId: string;
  estimateCode: string;
  estimateVersion: number;
  customerId: string;
  status: "ACTIVE" | "USED" | "REVOKED";
  expiresAt: TimestampLike;
  usedAt: TimestampLike | null;
  usedDecision: "approve" | "reject" | null;
  revokedAt: TimestampLike | null;
  revokedReason: string | null;
  createdAt: TimestampLike;
  createdBy: string;
}

export interface PublicEstimateApprovalView {
  state: "VALID" | "INVALID" | "EXPIRED" | "USED" | "REVOKED" | "SUPERSEDED";
  message: string;
  repairId: string | null;
  laptop: string | null;
  expiresAt: string | null;
  decidedAt: string | null;
  decision: "approve" | "reject" | null;
  estimate: {
    code: string;
    version: number;
    status: EstimateStatus;
    lines: EstimateLine[];
    subtotalPaise: Paise;
    discountPaise: Paise;
    taxRateBps: number;
    taxPaise: Paise;
    totalPaise: Paise;
    validUntil: string;
    notes: string | null;
  } | null;
}

/* -------------------------------- dealers ----------------------------------- */

export interface DealerSubmissionDoc extends Audited {
  id: string;
  code: string;
  dealerId: string;
  dealerName: string;
  endCustomerName: string;
  endCustomerPhone: string;
  laptop: LaptopInfo;
  problemCategory: ProblemCategory;
  /** Problems picked from the problem list (keys). */
  problems?: string[];
  description: string;
  physicalCondition: string;
  accessories: string | null;
  images: string[];
  voiceNote: string | null;
  preferredLocale: Locale;
  notes: string | null;
  status: SubmissionStatus;
  reviewNote: string | null;
  dealerPricePaise: Paise | null;
  serviceId: string | null;
  serviceCode: string | null;
  serviceStatus: ServiceStatus | null;
}

export interface DealerTransactionDoc {
  id: string;
  dealerId: string;
  serviceId: string | null;
  type: DealerTxnType;
  amountPaise: Paise;
  currency: "INR";
  reference: string | null;
  notes: string | null;
  status: "POSTED" | "VOID";
  balanceAfterPaise: Paise;
  createdBy: string;
  createdAt: TimestampLike;
}

export interface DealerOrderDoc extends Audited {
  id: string;
  code: string;
  dealerId: string;
  dealerName: string;
  kind: DealerOrderKind;
  itemId: string | null;
  itemTitle: string;
  sku: string | null;
  quantity: number;
  requestedNotes: string | null;
  listUnitPricePaise: Paise | null;
  quotedUnitPricePaise: Paise | null;
  quotedTotalPaise: Paise | null;
  quoteNotes: string | null;
  status: DealerOrderStatus;
  paymentStatus: "UNPAID" | "PARTIAL" | "PAID";
  invoiceRef: string | null;
  statusNote: string | null;
}

/* -------------------------------- finance ----------------------------------- */

export interface PaymentDoc {
  id: string;
  code: string;
  serviceId: string;
  serviceCode: string;
  customerId: string;
  type: PaymentType;
  amountPaise: Paise;
  method: PaymentMethod;
  reference: string | null;
  notes: string | null;
  status: "COMPLETED" | "PENDING" | "FAILED";
  reversesPaymentId: string | null;
  reversed: boolean;
  receivedBy: Actor;
  createdAt: TimestampLike;
}

export interface InvoiceDoc extends Audited {
  id: string;
  code: string;
  serviceId: string;
  serviceCode: string;
  customerId: string;
  dealerId?: string | null;
  customerName: string;
  customerPhone: string;
  laptop: LaptopInfo;
  diagnosisSummary: string | null;
  lines: EstimateLine[];
  subtotalPaise: Paise;
  discountPaise: Paise;
  taxPaise: Paise;
  taxRateBps: number;
  totalPaise: Paise;
  paidPaise: Paise;
  balancePaise: Paise;
  paymentMethods: PaymentMethod[];
  warrantyDays: number;
  pdfPath: string | null;
  issuedAt: TimestampLike;
}

/* ------------------------------- inventory ---------------------------------- */

export interface InventoryItemDoc extends Audited {
  id: string;
  code: string;
  name: string;
  sku: string;
  category: string;
  brand: string | null;
  compatibleModels: string[];
  supplierId: string | null;
  purchaseCostPaise: Paise;
  sellingPricePaise: Paise;
  stock: number;
  reserved: number;
  minStock: number;
  location: string | null;
  active: boolean;
}

export interface InventoryTransactionDoc {
  id: string;
  itemId: string;
  itemName: string;
  type: InventoryTxnType;
  quantity: number;
  stockAfter: number;
  reservedAfter: number;
  serviceId: string | null;
  reason: string | null;
  unitCostPaise: Paise | null;
  actor: Actor;
  createdAt: TimestampLike;
}

export interface SupplierDoc extends Audited {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
}

/* ------------------------------- attendance --------------------------------- */

export interface AttendanceHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

/** Admin-configurable attendance policy (Settings → Attendance). */
export interface AttendancePolicySettings {
  shiftStart: string; // "10:00"
  shiftEnd?: string; // "22:00" — standard day is shiftEnd − shiftStart (12 h by default)
  graceMinutes: number; // late after shiftStart + grace
  /** Leaving earlier than shiftEnd − this many minutes counts as an early departure. */
  earlyLeaveGraceMinutes?: number;
  /** Worked less than this many hours on a working day → half day (otherwise present). */
  halfDayBelowHours?: number;
  /** Monthly attendance is calculated against this many working days (26). */
  monthlyWorkingDays?: number;
  /** Weekly days off (0 = Sunday). */
  weeklyOffDays?: number[];
  /** Exclude India's central-government gazetted holidays automatically. */
  includeNationalHolidays?: boolean;
  /** Gazetted dates the shop works on anyway (removed from the automatic list). */
  workingOnHolidays?: string[];
  /** Extra shop holidays (festivals, local holidays). */
  extraHolidays?: AttendanceHoliday[];
}

export type AttendanceStatusOverride = "present" | "half_day" | "absent";

export interface AttendanceCorrectionSnapshot {
  checkInAt: string | null;
  checkOutAt: string | null;
  workedMinutes: number;
  statusOverride: AttendanceStatusOverride | null;
}

export interface AttendanceCorrectionEntry {
  correctedAt: string;
  correctedByUid: string;
  correctedByName: string;
  reason: string;
  before: AttendanceCorrectionSnapshot | null;
  after: AttendanceCorrectionSnapshot;
}

export interface AttendancePolicySnapshot {
  shiftStart: string;
  shiftEnd: string;
  graceMinutes: number;
  earlyLeaveGraceMinutes: number;
  halfDayBelowHours: number;
}

/** Staff "coming late" request for one day (id `${staffId}_${date}`), decided by the admin. */
export interface LateRequestDoc {
  id: string;
  staffId: string;
  staffName: string;
  date: string;
  /** "HH:MM" IST the staff member expects to arrive. */
  expectedTime: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  decisionNote: string | null;
  /** Check-in time the admin recorded on approval. */
  approvedCheckIn: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  previousDecisionNote?: string | null;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export interface AttendanceDoc {
  id: string; // `${staffId}_${date}`
  staffId: string;
  staffName: string;
  date: string;
  checkInAt: TimestampLike | null;
  checkOutAt: TimestampLike | null;
  workedMinutes: number;
  late: boolean;
  corrected: boolean;
  updatedAt: TimestampLike;
  /** How check-in was verified: live selfie + blink, selfie only, or no camera (flagged for admin review). */
  verification?: "photo_blink" | "photo" | "none";
  /** Check-in selfie (minimum evidence; no biometric template is stored). */
  checkInPhotoUrl?: string | null;
  /** Who ended the session: the staff member, the 10 PM automatic close, or an admin correction. */
  checkOutMethod?: "staff" | "auto" | "admin" | null;
  /** "auto" = recorded by the 11:00 IST scheduled job (staff hadn't checked in); "admin" = created by correction. */
  checkInMethod?: "staff" | "auto" | "admin" | null;
  /** Explicit admin status override (null/omitted means derive from worked hours and current policy). */
  statusOverride?: AttendanceStatusOverride | null;
  /** Marked absent by the 11:00 AM job (no check-in by the cutoff). */
  autoAbsent?: boolean;
  absentReason?: string | null;
  /** Set when the admin approved a late arrival request and added the attendance. */
  lateApproved?: boolean;
  lateRequestId?: string | null;
  /** Latest admin correction reason, actor, and timestamp for direct audit visibility. */
  correctionReason?: string | null;
  correctedBy?: { uid: string; name: string } | null;
  correctedAt?: TimestampLike | null;
  /** Immutable original check-in/out snapshot captured before the first admin edit. */
  originalRecord?: {
    checkInAt: TimestampLike | null;
    checkOutAt: TimestampLike | null;
    workedMinutes: number;
    verification?: "photo_blink" | "photo" | "none";
    checkInMethod?: "staff" | "auto" | "admin" | null;
    checkOutMethod?: "staff" | "auto" | "admin" | null;
  } | null;
  /** Chronological audit trail of every admin correction on this attendance record. */
  correctionHistory?: AttendanceCorrectionEntry[];
  /** Policy active when this record was captured, distinguishing historical shift terms from current policy. */
  policySnapshot?: AttendancePolicySnapshot | null;
}

export interface LeaveRequestDoc extends Audited {
  id: string;
  staffId: string;
  staffName: string;
  from: string;
  to: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  decisionNote: string | null;
}

export interface InAppNotificationDoc {
  id: string;
  recipientUid: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: TimestampLike;
}

/* --------------------------------- system ----------------------------------- */

export interface AuditLogDoc {
  id: string;
  action: string;
  actor: Actor;
  targetType: string;
  targetId: string | null;
  summary: string;
  before?: unknown;
  after?: unknown;
  reason: string | null;
  requestId: string | null;
  at: TimestampLike;
  /** Admin "Delete": hidden from the Activity log, kept for the record. */
  hidden?: boolean;
  hiddenBy?: Actor | null;
  hiddenAt?: TimestampLike | null;
  hiddenReason?: string | null;
}

export interface BusinessSettingsDoc {
  profile: {
    businessName: string;
    legalName?: string | null;
    shopNumber?: string | null;
    shopNumberConfirmed?: boolean;
    tagline?: string | null;
    phone: string;
    whatsappNumber?: string | null;
    alternatePhone?: string | null;
    thirdPhone?: string | null;
    email: string;
    address: string;
    landmark?: string | null;
    city: string;
    state: string;
    pincode: string;
    gstin?: string | null;
    mapUrl?: string | null;
    mapEmbedUrl?: string | null;
    youtubeUrl?: string | null;
    facebookUrl?: string | null;
    instagramUrl?: string | null;
    linkedinUrl?: string | null;
    xUrl?: string | null;
    telegramUrl?: string | null;
    logoPath?: string | null;
    defaultLocale: Locale;
    timezone: string;
    currency: string;
  } | null;
  workingHours: { day: number; open: boolean; from: string; to: string }[];
  holidays: string[];
  booking: { maxPerSlot: number; maxDaysAhead: number; slots: string[] };
  numbering: Record<"booking" | "service" | "dealer" | "submission" | "invoice" | "payment" | "estimate", string>;
  tax: { gstRateBps: number; pricesIncludeTax: boolean; taxLabel: string };
  warranty: { defaultDays: number; terms: string | null };
  payments: { allowAdvance: boolean; methods: PaymentMethod[] };
  attendance: AttendancePolicySettings;
  /** Editable WhatsApp Click-to-Chat message templates (missing keys use the built-in defaults). */
  whatsappTemplates?: Partial<Record<string, string>>;
  invoiceTerms: string | null;
  onboardingCompleted?: boolean;
  updatedAt?: TimestampLike;
}

export interface DashboardAggregateDoc {
  bookingsByStatus: Partial<Record<BookingStatus, number>>;
  servicesByStatus: Partial<Record<ServiceStatus, number>>;
  totals: { bookings: number; services: number; customers: number; dealers: number; staff: number; completedServices: number };
  outstandingPaise: Paise;
  dealerOutstandingPaise: Paise;
  updatedAt?: TimestampLike;
}

export interface DailyRevenueDoc {
  date: string;
  collectedPaise: Paise;
  refundedPaise: Paise;
  payments: number;
  bookings: number;
  servicesCreated: number;
  servicesDelivered: number;
}

/* ----------------------------------- API ------------------------------------ */

export type ApiErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "ACCOUNT_INACTIVE"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INVALID_TRANSITION"
  | "BUSINESS_RULE"
  | "NOT_CONFIGURED"
  | "NOT_IMPLEMENTED"
  | "RATE_LIMITED"
  | "INTERNAL";

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  /** Business-rule code from @lsc/business-rules, e.g. BALANCE_OUTSTANDING. */
  rule?: string;
  fieldErrors?: Record<string, string[]>;
  requestId?: string;
}

export type ApiResponse<T> = { ok: true; data: T; requestId?: string } | { ok: false; error: ApiError };

export interface HealthStatus {
  status: "ok";
  environment: string;
  firebase: { clientConfigured: boolean; adminConfigured: boolean; emulator: boolean; projectId: string | null };
  time: string;
}

/** Repair details returned only after the customer proves ownership of the registered mobile via OTP. */
export interface VerifiedTrackingResult {
  serviceId: string;
  serviceCode: string;
  status: ServiceStatus;
  laptop: string;
  problem: string;
  receivedAt: string | null;
  lastUpdatedAt: string;
  readyForCollection: boolean;
  timeline: { type: string; message: string; toStatus: ServiceStatus | null; at: string | null }[];
  estimates: { id: string; code: string; version: number; status: EstimateStatus; lines: EstimateLine[]; subtotalPaise: Paise; discountPaise: Paise; taxPaise: Paise; taxRateBps: number; totalPaise: Paise; validUntil: string; awaitingDecision: boolean }[];
  payments: { code: string; type: PaymentType; method: PaymentMethod; amountPaise: Paise; at: string | null }[];
  finance: { chargesTotalPaise: Paise; netPaidPaise: Paise; balancePaise: Paise };
  invoice: { id: string; code: string } | null;
  warrantyUntil: string | null;
}

export interface PublicTrackingResult {
  serviceCode: string;
  status: ServiceStatus;
  laptop: string;
  receivedAt: string | null;
  lastUpdatedAt: string;
  readyForCollection: boolean;
}

export interface ReportResult {
  type: string;
  from: string;
  to: string;
  columns: string[];
  rows: (string | number)[][];
  summary: Record<string, number>;
  truncated: boolean;
}

/* ------------------------------ refurbished --------------------------------- */

export interface RefurbishedListingDoc extends Audited {
  id: string;
  title: string;
  brand: string;
  model: string;
  processor: string | null;
  ramGb: number | null;
  storage: string | null;
  display: string | null;
  graphics?: string | null;
  batteryCondition?: string | null;
  serialNumber?: string | null;
  description?: string | null;
  grade: RefurbishedGrade;
  conditionNotes: string | null;
  pricePaise: Paise;
  /** Discount off pricePaise; selling price = pricePaise − discountPaise. */
  discountPaise?: Paise;
  warrantyMonths: number;
  images: string[];
  status: RefurbishedStatus;
  /** Set when removed by an admin (kept for sales history). */
  deleted?: boolean;
  /** Set when sold through Refurbished sales. */
  soldSaleId?: string | null;
  /** Content approval workflow (see server content-workflow). */
  workflow?: "draft" | "pending" | "approved" | "rejected";
  createdByUid?: string | null;
  createdByName?: string | null;
  reviewNote?: string | null;
  reviewedByName?: string | null;
}

/* ---------------------------- staff money entries --------------------------- */

export interface StaffTransactionDoc {
  id: string;
  staffUid: string;
  staffName: string;
  type: StaffTxnType;
  amountPaise: Paise;
  method: PaymentMethod;
  serviceId: string | null;
  serviceCode: string | null;
  repairId: string | null;
  occurredAt: TimestampLike;
  note: string | null;
  status: StaffTxnStatus;
  reviewedBy: Actor | null;
  reviewedAt: TimestampLike | null;
  reviewNote: string | null;
  createdAt: TimestampLike;
}

/* ------------------------------ website content ----------------------------- */

/** Feedback submitted on this website. Never presented as a Google review. */
export interface CustomerReviewDoc {
  id: string;
  name: string;
  rating: number;
  message: string;
  status: CustomerReviewStatus;
  moderatedBy: Actor | null;
  moderatedAt: TimestampLike | null;
  createdAt: TimestampLike;
}

export interface BlogPostDoc {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string | null;
  coverAlt: string | null;
  category: BlogCategory;
  tags: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  status: BlogStatus;
  publishedAt: TimestampLike | null;
  authorName: string;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
  updatedBy: string;
  workflow?: "draft" | "pending" | "approved" | "rejected";
  createdByUid?: string | null;
  createdByName?: string | null;
  reviewNote?: string | null;
  reviewedByName?: string | null;
}

/* --------------------------- dealer laptop sales ---------------------------- */

/** Technical specifications. Every field is optional: dealers must never be forced to invent specs. */
export interface ProductSpecifications {
  processorBrand: string | null;
  processorModel: string | null;
  processorGeneration: string | null;
  ramGb: number | null;
  ramType: string | null;
  storageType: ProductStorageType | null;
  storageGb: number | null;
  graphics: string | null;
  graphicsMemoryGb: number | null;
  displaySizeInches: number | null;
  displayResolution: string | null;
  operatingSystem: string | null;
  batteryCondition: string | null;
  keyboardLayout: string | null;
  colour: string | null;
  weightKg: number | null;
}

export interface ProductWarranty {
  available: boolean;
  durationMonths: number | null;
  description: string | null;
}

/**
 * A dealer's laptop advertisement (Module A). No order, reservation or payment is ever created
 * from it. `isPublic` is derived server-side: APPROVED && published && available.
 */
export interface DealerProductDoc extends Audited {
  id: string;
  dealerId: string;
  /** Denormalised for admin lists and the public card; refreshed from the dealer profile on every save. */
  dealerName: string;
  slug: string;
  title: string;
  brand: ProductBrand;
  model: string;
  category: ProductCategory;
  condition: ProductCondition;
  shortDescription: string;
  description: string;
  specifications: ProductSpecifications;
  pricePaise: Paise;
  /** Only stored when strictly greater than the selling price (never a fabricated discount). */
  originalPricePaise: Paise | null;
  /** Derived from the two prices; null when there is no genuine discount. */
  discountPercent: number | null;
  priceNegotiable: boolean;
  offerDescription: string | null;
  /** Storage object paths, in display order. images[0] is the primary image. */
  images: string[];
  primaryImage: string | null;
  availability: ProductAvailability;
  quantity: number;
  warranty: ProductWarranty;
  returnPolicy: string | null;
  approvalStatus: ProductApprovalStatus;
  publicationStatus: ProductPublicationStatus;
  isPublic: boolean;
  submittedAt: TimestampLike | null;
  approvedAt: TimestampLike | null;
  approvedBy: string | null;
  publishedAt: TimestampLike | null;
  soldAt: TimestampLike | null;
  /** Latest reviewer message (rejection reason or requested changes). */
  reviewNote: string | null;
  /** True when an approved listing was edited and awaits re-approval. */
  reapproval: boolean;
  /** Deduplicated counters (unique visitor per product per day). */
  viewCount: number;
  whatsappClickCount: number;
  callClickCount: number;
  enquiryCount: number;
}

export interface ProductHistoryEntry {
  id: string;
  action: string;
  actor: Actor;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  at: TimestampLike;
}

/** Public, sanitised listing returned by the catalogue commands. */
export interface PublicProduct {
  id: string;
  slug: string;
  title: string;
  brand: ProductBrand;
  model: string;
  category: ProductCategory;
  condition: ProductCondition;
  shortDescription: string;
  description: string;
  specifications: ProductSpecifications;
  pricePaise: Paise;
  originalPricePaise: Paise | null;
  discountPercent: number | null;
  priceNegotiable: boolean;
  offerDescription: string | null;
  images: string[];
  availability: ProductAvailability;
  warranty: ProductWarranty;
  returnPolicy: string | null;
  publishedAtMs: number | null;
  dealer: { id: string; businessName: string; city: string; phone: string };
}

export interface ProductEnquiryDoc extends Audited {
  id: string;
  productId: string;
  productTitle: string;
  dealerId: string;
  customerName: string;
  customerPhone: string;
  message: string;
  preferredContactMethod: ContactMethod;
  status: ProductEnquiryStatus;
  followUpAt: TimestampLike | null;
  lastNote: string | null;
}

/* --------------------------------- reviews ---------------------------------- */

export type ReviewSource = "historical_import" | "google_business_profile";

export interface GoogleReviewDoc {
  id: string;
  source: ReviewSource;
  reviewerName: string;
  /** 1–5, or null when the source did not state a rating (never guessed). */
  rating: number | null;
  text: string | null;
  /** Relative or absolute date exactly as provided by the source. */
  dateLabel: string | null;
  publishedAt: string | null;
  ownerReply: { text: string; dateLabel: string | null } | null;
  hidden: boolean;
  fingerprint: string;
  updatedAt?: TimestampLike;
}

export interface ReviewSyncStatusDoc {
  lastAttemptAt: TimestampLike | null;
  lastSuccessAt: TimestampLike | null;
  lastError: string | null;
  imported: number;
  configured: boolean;
}

/** Customer-safe repair status returned for an unpredictable Repair ID (no OTP/login required). */
export interface PublicRepairTrackingResult {
  kind: "booking" | "service";
  repairId: string;
  referenceCode: string;
  customerFirstName: string;
  status: ServiceStatus | BookingStatus;
  laptop: string;
  laptopBrand: string;
  laptopModel: string;
  /** Masked serial number (last 4 chars only) when recorded, or null. Never returns raw serial. */
  serialNumberMasked: string | null;
  problemCategory: ProblemCategory;
  problemDescription: string;
  /** Problem labels picked at registration. */
  problems?: string[];
  bookingDate: string | null;
  preferredDate: string | null;
  preferredSlot: string | null;
  receivedAt: string | null;
  estimatedDeliveryAt: string | null;
  lastUpdatedAt: string;
  readyForCollection: boolean;
  timeline: { type: string; message: string; toStatus: ServiceStatus | BookingStatus | null; at: string | null }[];
  estimates: {
    id: string;
    code: string;
    version: number;
    status: EstimateStatus;
    lines: EstimateLine[];
    subtotalPaise: Paise;
    discountPaise: Paise;
    taxPaise: Paise;
    taxRateBps: number;
    totalPaise: Paise;
    validUntil: string;
    awaitingDecision: boolean;
    requiresApprovalToken: boolean;
  }[];
  warrantyUntil: string | null;
  warrantyDays: number | null;
}

/* ----------------------------- media & gallery ------------------------------ */

export interface MediaItemDoc extends Audited {
  id: string;
  type: MediaItemType;
  title: string;
  caption: string | null;
  /** Official Instagram post/reel permalink (when type === "instagram"). */
  instagramUrl: string | null;
  /** Authorized Firebase Storage path (when type === "photo" | "video"). */
  storagePath: string | null;
  /** Optional thumbnail Storage path for videos. */
  thumbnailPath: string | null;
  displayOrder: number;
  active: boolean;
  category?: string | null;
  altText?: string | null;
  workflow?: "draft" | "pending" | "approved" | "rejected";
  createdByUid?: string | null;
  createdByName?: string | null;
  reviewNote?: string | null;
  reviewedByName?: string | null;
}

/* -------------------------------- expenses ---------------------------------- */

export interface ExpenseDoc extends Audited {
  id: string;
  date: string;
  category: ExpenseCategory;
  title: string;
  amountPaise: Paise;
  method: PaymentMethod;
  vendor: string | null;
  notes: string | null;
  /** Removed by an admin: kept for history, not counted. */
  voided?: boolean;
  voidReason?: string | null;
}

/** Laptop photo attached to a repair (serviceJobs/{id}/photos). */
export interface ServicePhotoDoc {
  id: string;
  serviceId: string;
  repairId: string | null;
  laptopId: string | null;
  serviceCode: string;
  dealerId: string | null;
  url: string;
  category: "condition" | "damage" | "progress" | "component" | "completed" | "other";
  caption: string | null;
  uploadedBy: Actor;
  removed: boolean;
  createdAt: TimestampLike;
}
