import { can } from "@lsc/business-rules";
import { COLLECTIONS, type Permission, type UserRole } from "@lsc/constants";
import * as S from "@lsc/validation";
import { toFieldErrors, z } from "@lsc/validation";
import { writeSecurityEvent } from "./audit";
import type { Caller, CommandContext } from "./context";
import { AppError, forbidden } from "./errors";
import { db } from "./firebase";
import * as assignment from "./modules/assignment";
import * as paymentDesk from "./modules/payment-desk";
import * as attendance from "./modules/attendance";
import * as bookings from "./modules/bookings";
import * as dealerOrders from "./modules/dealer-orders";
import * as dealers from "./modules/dealers";
import * as sales from "./modules/dealer-products";
import * as staffMoney from "./modules/staff-money";
import * as website from "./modules/website";
import * as expenses from "./modules/expenses";
import * as finance from "./modules/finance";
import * as inventory from "./modules/inventory";
import * as contentWorkflow from "./modules/content-workflow";
import * as customers from "./modules/customers";
import * as sitePosts from "./modules/site-posts";
import * as money from "./modules/money";
import * as digitalProfile from "./modules/digital-profile";
import * as qrDesigns from "./modules/qr-designs";
import * as identifiers from "./modules/identifiers";
import * as auditLog from "./modules/audit-log";
import * as photos from "./modules/photos";
import * as offers from "./modules/offers";
import * as repairFlow from "./modules/repair-flow";
import * as gbp from "./reviews/gbp";
import * as invitations from "./modules/invitations";
import * as media from "./modules/media";
import * as pub from "./modules/public";
import * as reports from "./modules/reports";
import * as services from "./modules/services";
import * as settings from "./modules/settings";
import * as refurbished from "./modules/refurbished";
import * as productSales from "./modules/sales";
import * as users from "./modules/users";
import * as reviews from "./reviews/service";
import * as push from "./notifications/push";

type Access =
  | { kind: "public" }
  | { kind: "token" } // verified token, profile may not exist yet
  | { kind: "user"; roles: readonly UserRole[]; permission?: Permission };

interface CommandDef {
  schema: z.ZodType;
  access: Access;
  handler: (ctx: CommandContext, input: never, token?: unknown) => Promise<unknown>;
}

const empty = z.object({}).strict();
const ADMIN: readonly UserRole[] = ["admin"];
const STAFF: readonly UserRole[] = ["admin", "staff"];
const ANY: readonly UserRole[] = ["admin", "staff", "dealer", "customer"];
const staff = (permission: Permission): Access => ({ kind: "user", roles: STAFF, permission });
const admin: Access = { kind: "user", roles: ADMIN };

/**
 * Every backend operation, its input schema and who may call it. Handlers additionally enforce
 * record ownership and business-state rules. Unknown names are rejected.
 */
export const COMMANDS: Record<string, CommandDef> = {
  // ---- public ----
  createBooking: { schema: S.createBookingSchema, access: { kind: "public" }, handler: bookings.createBooking as never },
  getSlotAvailability: { schema: z.object({ date: z.string().nullish().transform((v) => v ?? undefined) }), access: { kind: "public" }, handler: bookings.getSlotAvailability as never },
  listPublicRefurbished: { schema: empty, access: { kind: "public" }, handler: refurbished.listPublicRefurbished as never },
  listPublicReviews: { schema: empty, access: { kind: "public" }, handler: reviews.listPublicReviews as never },
  listPublicMedia: { schema: empty, access: { kind: "public" }, handler: media.listPublicMedia as never },
  trackByRepairId: { schema: S.trackRepairIdSchema, access: { kind: "public" }, handler: pub.trackByRepairId as never },
  decideEstimateByRepairId: { schema: S.repairIdDecisionSchema, access: { kind: "public" }, handler: pub.decideEstimateByRepairId as never },
  getBootstrapStatus: { schema: empty, access: { kind: "public" }, handler: users.getBootstrapStatus as never },
  bootstrapInitialAdmin: { schema: S.bootstrapAdminSchema, access: { kind: "public" }, handler: users.bootstrapInitialAdmin as never },
  submitContactRequest: { schema: S.contactRequestSchema, access: { kind: "public" }, handler: pub.submitContactRequest as never },
  validateInvitation: { schema: S.validateInvitationSchema, access: { kind: "public" }, handler: users.validateInvitation as never },
  completeInvitation: { schema: S.completeInvitationSchema, access: { kind: "public" }, handler: users.completeInvitation as never },
  getInvitationByToken: { schema: S.getInvitationByTokenSchema, access: { kind: "public" }, handler: invitations.getInvitationByToken as never },
  getPublicBusinessProfile: { schema: empty, access: { kind: "public" }, handler: settings.getPublicBusinessProfile as never },
  listPublicProducts: { schema: S.listPublicProductsSchema, access: { kind: "public" }, handler: sales.listPublicProducts as never },
  getPublicProduct: { schema: S.productSlugSchema, access: { kind: "public" }, handler: sales.getPublicProduct as never },
  recordProductEvent: { schema: S.recordProductEventSchema, access: { kind: "public" }, handler: sales.recordProductEvent as never },
  submitProductEnquiry: { schema: S.submitProductEnquirySchema, access: { kind: "public" }, handler: sales.submitProductEnquiry as never },

  // ---- session ----
  getCurrentUserProfile: { schema: empty, access: { kind: "token" }, handler: (async (_ctx: CommandContext, _i: unknown, token: unknown) => users.getCurrentUserProfile(token as never)) as never },
  acceptInvitation: { schema: S.acceptInvitationSchema, access: { kind: "token" }, handler: ((ctx: CommandContext, input: never, token: unknown) => invitations.acceptInvitation(ctx, input, token as never)) as never },
  updateMyProfile: { schema: S.updateMyProfileSchema, access: { kind: "user", roles: ANY }, handler: users.updateMyProfile as never },
  markNotificationRead: { schema: S.notificationReadSchema, access: { kind: "user", roles: ANY }, handler: markNotificationRead as never },
  addServicePhotos: { schema: S.addServicePhotosSchema, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: photos.addServicePhotos as never },
  removeServicePhoto: { schema: S.removeServicePhotoSchema, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: photos.removeServicePhoto as never },
  getMyDigitalProfile: { schema: empty, access: { kind: "user", roles: ["admin"] }, handler: digitalProfile.getMyDigitalProfile as never },
  saveDigitalProfile: { schema: S.saveDigitalProfileSchema, access: { kind: "user", roles: ["admin"] }, handler: digitalProfile.saveDigitalProfile as never },
  listMyQrDesigns: { schema: empty, access: { kind: "user", roles: ["admin"] }, handler: qrDesigns.listMyQrDesigns as never },
  saveQrDesign: { schema: S.saveQrDesignSchema, access: { kind: "user", roles: ["admin"] }, handler: qrDesigns.saveQrDesign as never },
  deleteQrDesign: { schema: S.qrDesignRefSchema, access: { kind: "user", roles: ["admin"] }, handler: qrDesigns.deleteQrDesign as never },
  listOffers: { schema: empty, access: staff("settings.manage"), handler: offers.listOffers as never },
  saveOffer: { schema: S.saveOfferSchema, access: staff("settings.manage"), handler: offers.saveOffer as never },
  setOfferActive: { schema: S.setOfferActiveSchema, access: staff("settings.manage"), handler: offers.setOfferActive as never },
  listPromotionRecipients: { schema: S.promotionRecipientsSchema, access: staff("settings.manage"), handler: offers.listPromotionRecipients as never },
  deleteOffer: { schema: S.offerIdSchema, access: staff("settings.manage"), handler: offers.deleteOffer as never },
  setRepairStage: { schema: S.setRepairStageSchema, access: staff("services.update"), handler: repairFlow.setRepairStage as never },
  updateRepairDetails: { schema: S.updateRepairDetailsSchema, access: staff("services.update"), handler: repairFlow.updateRepairDetails as never },
  saveWhatsAppTemplates: { schema: S.saveWhatsAppTemplatesSchema, access: staff("whatsapp.manage"), handler: repairFlow.saveWhatsAppTemplates as never },
  getOrderBalance: { schema: S.orderBalanceSchema, access: staff("services.view"), handler: repairFlow.getOrderBalance as never },
  logWhatsAppOpened: { schema: S.logWhatsAppOpenedSchema, access: staff("services.view"), handler: repairFlow.logWhatsAppOpened as never },
  deleteServiceJob: { schema: S.deleteServiceJobSchema, access: { kind: "user", roles: ["admin"] }, handler: identifiers.deleteServiceJob as never },
  setAuditLogHidden: { schema: S.setAuditLogHiddenSchema, access: { kind: "user", roles: ["admin"] }, handler: auditLog.setAuditLogHidden as never },
  updateRepairIdentifiers: { schema: S.updateRepairIdentifiersSchema, access: { kind: "user", roles: ["admin", "staff"] }, handler: identifiers.updateRepairIdentifiers as never },
  registerPushToken: { schema: S.pushTokenSchema, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: push.registerPushToken as never },
  unregisterPushToken: { schema: S.pushTokenRemoveSchema, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: push.unregisterPushToken as never },
  myPushDevices: { schema: empty, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: push.myPushDevices as never },

  // ---- invitations (admin only) ----
  createStaffInvitation: { schema: S.createStaffInvitationSchema, access: admin, handler: invitations.createStaffInvitation as never },
  createDealerInvitation: { schema: S.createDealerInvitationSchema, access: admin, handler: invitations.createDealerInvitation as never },
  listInvitations: { schema: S.listInvitationsSchema, access: admin, handler: invitations.listInvitations as never },
  revokeInvitationRecord: { schema: S.revokeInvitationRecordSchema, access: admin, handler: invitations.revokeInvitation as never },
  regenerateInvitation: { schema: S.regenerateInvitationSchema, access: admin, handler: invitations.regenerateInvitation as never },

  // ---- users ----
  registerStaffAccount: { schema: S.registerStaffSchema, access: { kind: "user", roles: ADMIN }, handler: users.registerStaffAccount as never },
  createManagedUser: { schema: S.createManagedUserSchema, access: { kind: "user", roles: ADMIN }, handler: users.createManagedUser as never },
  updateManagedUser: { schema: S.updateManagedUserSchema, access: staff("staff.manage"), handler: users.updateManagedUser as never },
  setUserStatus: { schema: S.userStatusSchema, access: admin, handler: users.setUserStatus as never },
  deleteManagedUser: { schema: S.deleteManagedUserSchema, access: admin, handler: users.deleteManagedUser as never },
  changeUserRole: { schema: S.changeUserRoleSchema, access: admin, handler: users.changeUserRole as never },
  resetUserAccess: { schema: S.resetUserAccessSchema, access: admin, handler: users.resetUserAccess as never },
  revokeUserSessions: { schema: S.uidSchema, access: admin, handler: users.revokeUserSessions as never },
  resendInvitation: { schema: S.resendInvitationSchema, access: admin, handler: users.resendInvitation as never },
  revokeInvitation: { schema: S.revokeInvitationSchema, access: admin, handler: users.revokeInvitation as never },
  updateUserPermissions: { schema: S.updatePermissionsSchema, access: admin, handler: users.updateUserPermissions as never },

  // ---- bookings ----
  confirmBooking: { schema: S.confirmBookingSchema, access: staff("bookings.update"), handler: bookings.confirmBooking as never },
  rescheduleBooking: { schema: S.rescheduleBookingSchema, access: staff("bookings.update"), handler: bookings.rescheduleBooking as never },
  requestBookingReschedule: { schema: S.rescheduleBookingSchema, access: { kind: "user", roles: ["customer"] }, handler: bookings.requestBookingReschedule as never },
  cancelBooking: { schema: S.reasonedBookingSchema, access: { kind: "user", roles: ANY }, handler: cancelBookingGuarded as never },
  rejectBooking: { schema: S.reasonedBookingSchema, access: staff("bookings.update"), handler: bookings.rejectBooking as never },
  restoreBooking: { schema: S.reasonedBookingSchema, access: admin, handler: bookings.restoreBooking as never },
  updateBooking: { schema: S.updateBookingSchema, access: staff("bookings.update"), handler: bookings.updateBooking as never },
  convertBookingToService: { schema: S.convertBookingSchema, access: staff("services.create"), handler: bookings.convertBookingToService as never },

  // ---- services ----
  searchCustomers: { schema: S.customerSearchSchema, access: { kind: "user", roles: STAFF }, handler: customers.searchCustomers as never },
  getCustomerHistory: { schema: S.customerHistorySchema, access: { kind: "user", roles: STAFF }, handler: customers.getCustomerHistory as never },
  listCustomers: { schema: S.listCustomersSchema, access: { kind: "user", roles: STAFF }, handler: customers.listCustomers as never },
  createCustomer: { schema: S.createCustomerSchema, access: { kind: "user", roles: STAFF }, handler: customers.createCustomer as never },
  updateCustomer: { schema: S.updateCustomerSchema, access: { kind: "user", roles: STAFF }, handler: customers.updateCustomer as never },
  archiveCustomer: { schema: S.archiveCustomerSchema, access: { kind: "user", roles: STAFF }, handler: customers.archiveCustomer as never },
  restoreCustomer: { schema: S.restoreCustomerSchema, access: { kind: "user", roles: STAFF }, handler: customers.restoreCustomer as never },
  deleteCustomer: { schema: S.deleteCustomerSchema, access: admin, handler: customers.deleteCustomer as never },
  getCustomerLinks: { schema: S.restoreCustomerSchema, access: { kind: "user", roles: STAFF }, handler: customers.getCustomerLinks as never },
  createWalkInService: { schema: S.createWalkInServiceSchema, access: staff("services.create"), handler: services.createWalkInService as never },
  completeServiceIntake: { schema: S.completeIntakeSchema, access: staff("services.update"), handler: services.completeServiceIntake as never },
  assignTechnician: { schema: S.assignTechnicianSchema, access: staff("services.assign"), handler: services.assignTechnician as never },
  updateServiceStatus: { schema: S.updateServiceStatusSchema, access: staff("services.update"), handler: services.updateServiceStatus as never },
  setCustomerStatus: { schema: S.setCustomerStatusSchema, access: staff("services.update"), handler: services.setCustomerStatus as never },
  updateEstimatedDelivery: { schema: S.updateEstimatedDeliverySchema, access: staff("services.update"), handler: services.updateEstimatedDelivery as never },
  addServiceTimelineEvent: { schema: S.timelineNoteSchema, access: staff("services.update"), handler: services.addServiceTimelineEvent as never },
  addInternalNote: { schema: S.internalNoteSchema, access: staff("services.view"), handler: services.addInternalNote as never },
  createDiagnosis: { schema: S.diagnosisSchema, access: staff("diagnosis.create"), handler: services.createDiagnosis as never },
  publishEstimate: { schema: S.publishEstimateSchema, access: staff("estimates.create"), handler: services.publishEstimate as never },
  issueEstimateApprovalToken: { schema: S.issueEstimateApprovalTokenSchema, access: { kind: "user", roles: STAFF }, handler: issueEstimateApprovalTokenGuarded as never },
  revokeEstimateApprovalToken: { schema: S.revokeEstimateApprovalTokenSchema, access: { kind: "user", roles: STAFF }, handler: revokeEstimateApprovalTokenGuarded as never },
  recordCustomerApproval: { schema: S.estimateDecisionSchema, access: { kind: "user", roles: ANY }, handler: services.recordCustomerApproval as never },
  recordRepairUpdate: { schema: S.repairUpdateSchema, access: staff("services.update"), handler: services.recordRepairUpdate as never },
  requestParts: { schema: S.requestPartsSchema, access: staff("services.update"), handler: services.requestParts as never },
  markPartsReceived: { schema: S.partsReceivedSchema, access: staff("services.update"), handler: services.markPartsReceived as never },
  recordPartsConsumption: { schema: S.partsUsageSchema, access: staff("services.update"), handler: inventory.recordPartsConsumption as never },
  completeQualityTesting: { schema: S.qualityTestingSchema, access: staff("services.update"), handler: services.completeQualityTesting as never },
  markReadyForCollection: { schema: S.serviceIdSchema, access: staff("services.update"), handler: services.markReadyForCollection as never },
  completeServiceDelivery: { schema: S.deliverySchema, access: staff("services.update"), handler: services.completeServiceDelivery as never },

  // ---- dealers ----
  createDealer: { schema: S.createDealerAccountSchema, access: staff("dealers.manage"), handler: dealers.createDealer as never },
  updateDealer: { schema: S.updateDealerSchema, access: staff("dealers.manage"), handler: dealers.updateDealer as never },
  createDealerSubmission: { schema: S.dealerSubmissionSchema, access: { kind: "user", roles: ["dealer"] }, handler: dealers.createDealerSubmission as never },
  updateDealerSubmission: { schema: S.updateDealerSubmissionSchema, access: { kind: "user", roles: ["dealer"] }, handler: dealers.updateDealerSubmission as never },
  reviewDealerSubmission: { schema: S.reviewSubmissionSchema, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: reviewSubmissionGuarded as never },
  convertDealerSubmissionToService: { schema: S.convertSubmissionSchema, access: staff("services.create"), handler: dealers.convertDealerSubmissionToService as never },
  createDealerLedgerTransaction: { schema: S.dealerLedgerSchema, access: admin, handler: dealers.createDealerLedgerTransaction as never },
  recordDealerSettlement: { schema: S.dealerLedgerSchema.omit({ type: true }), access: admin, handler: dealers.recordDealerSettlement as never },
  createDealerOrder: { schema: S.createDealerOrderSchema, access: { kind: "user", roles: ["dealer"] }, handler: dealerOrders.createDealerOrder as never },
  quoteDealerOrder: { schema: S.quoteDealerOrderSchema, access: staff("dealers.manage"), handler: dealerOrders.quoteDealerOrder as never },
  respondDealerOrder: { schema: S.respondDealerOrderSchema, access: { kind: "user", roles: ["dealer"] }, handler: dealerOrders.respondDealerOrder as never },
  updateDealerOrderStatus: { schema: S.updateDealerOrderStatusSchema, access: staff("dealers.manage"), handler: dealerOrders.updateDealerOrderStatus as never },

  // ---- dealer laptop sales (catalogue + enquiries only; never orders or payments) ----
  saveDealerProduct: { schema: S.saveDealerProductSchema, access: { kind: "user", roles: ["dealer"] }, handler: sales.saveDealerProduct as never },
  submitDealerProduct: { schema: S.dealerProductRefSchema, access: { kind: "user", roles: ["dealer"] }, handler: sales.submitDealerProduct as never },
  duplicateDealerProduct: { schema: S.duplicateDealerProductSchema, access: { kind: "user", roles: ["dealer"] }, handler: sales.duplicateDealerProduct as never },
  setDealerProductAvailability: { schema: S.dealerProductAvailabilitySchema, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: sales.setDealerProductAvailability as never },
  deleteDealerProduct: { schema: S.deleteDealerProductSchema, access: { kind: "user", roles: ["admin", "staff"] }, handler: sales.deleteDealerProduct as never },
  archiveDealerProduct: { schema: S.archiveDealerProductSchema, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: sales.archiveDealerProduct as never },
  reviewDealerProduct: { schema: S.reviewDealerProductSchema, access: staff("dealers.manage"), handler: sales.reviewDealerProduct as never },
  setDealerProductPublication: { schema: S.dealerProductPublicationSchema, access: staff("dealers.manage"), handler: sales.setDealerProductPublication as never },
  updateProductEnquiry: { schema: S.updateProductEnquirySchema, access: { kind: "user", roles: ["admin", "staff", "dealer"] }, handler: sales.updateProductEnquiry as never },

  // ---- staff money entries (staff record; admin verifies) ----
  recordStaffTransaction: { schema: S.recordStaffTransactionSchema, access: { kind: "user", roles: STAFF }, handler: staffMoney.recordStaffTransaction as never },
  reviewStaffTransaction: { schema: S.reviewStaffTransactionSchema, access: admin, handler: staffMoney.reviewStaffTransaction as never },

  // ---- website content ----
  submitContent: { schema: S.contentRefSchema, access: { kind: "user", roles: STAFF }, handler: contentWorkflow.submitContent as never },
  reviewContent: { schema: S.reviewContentSchema, access: { kind: "user", roles: STAFF }, handler: contentWorkflow.reviewContent as never },
  setContentPublished: { schema: S.setContentPublishedSchema, access: { kind: "user", roles: STAFF }, handler: contentWorkflow.setContentPublished as never },
  listContent: { schema: S.listContentSchema, access: { kind: "user", roles: STAFF }, handler: contentWorkflow.listContent as never },
  saveSitePost: { schema: S.saveSitePostSchema, access: { kind: "user", roles: STAFF }, handler: sitePosts.saveSitePost as never },
  deleteSitePost: { schema: S.sitePostRefSchema, access: { kind: "user", roles: STAFF }, handler: sitePosts.deleteSitePost as never },
  saveBlogPost: { schema: S.saveBlogPostSchema, access: { kind: "user", roles: STAFF }, handler: website.saveBlogPost as never },
  setBlogPostStatus: { schema: S.setBlogPostStatusSchema, access: { kind: "user", roles: STAFF }, handler: website.setBlogPostStatus as never },
  deleteBlogPost: { schema: S.blogPostRefSchema, access: admin, handler: website.deleteBlogPost as never },

  // ---- finance ----
  searchDeliveredRepairs: { schema: S.paymentDeskSearchSchema, access: staff("payments.create"), handler: paymentDesk.searchDeliveredRepairs as never },
  listRepairPayments: { schema: S.serviceIdSchema, access: staff("payments.create"), handler: paymentDesk.listRepairPayments as never },
  createPayment: { schema: S.createPaymentSchema, access: staff("payments.create"), handler: finance.createPayment as never },
  recordRefund: { schema: S.refundSchema, access: staff("payments.refund"), handler: finance.recordRefund as never },
  createPaymentAdjustment: { schema: S.reversalSchema, access: admin, handler: finance.createPaymentAdjustment as never },
  generateInvoice: { schema: S.generateInvoiceSchema, access: staff("invoices.create"), handler: finance.generateInvoice as never },
  // Product invoices & refurbished sales. Handlers check invoices.* / sales.* (admin always allowed).
  createInvoice: { schema: S.createInvoiceSchema, access: { kind: "user", roles: STAFF }, handler: productSales.createInvoice as never },
  updateInvoice: { schema: S.updateInvoiceSchema, access: { kind: "user", roles: STAFF }, handler: productSales.updateInvoice as never },
  listInvoices: { schema: S.listInvoicesSchema, access: { kind: "user", roles: STAFF }, handler: productSales.listInvoices as never },
  getInvoiceShare: { schema: S.invoiceRefSchema, access: { kind: "user", roles: STAFF }, handler: productSales.getInvoiceShare as never },
  recordInvoicePayment: { schema: S.recordInvoicePaymentSchema, access: { kind: "user", roles: STAFF }, handler: productSales.recordInvoicePayment as never },
  updateInvoicePayment: { schema: S.updateInvoicePaymentSchema, access: { kind: "user", roles: STAFF }, handler: productSales.updateInvoicePayment as never },
  cancelInvoice: { schema: S.cancelInvoiceSchema, access: admin, handler: productSales.cancelInvoice as never },
  recordRefurbishedSale: { schema: S.recordRefurbishedSaleSchema, access: { kind: "user", roles: STAFF }, handler: productSales.recordRefurbishedSale as never },
  listRefurbishedSales: { schema: empty, access: { kind: "user", roles: STAFF }, handler: productSales.listRefurbishedSales as never },
  cancelRefurbishedSale: { schema: S.cancelRefurbishedSaleSchema, access: admin, handler: productSales.cancelRefurbishedSale as never },
  getMoneySummary: { schema: S.getMoneySummarySchema, access: { kind: "user", roles: STAFF }, handler: money.getMoneySummary as never },
  syncMoneyRecords: { schema: empty, access: admin, handler: money.syncMoneyRecords as never },
  createExpense: { schema: S.createExpenseSchema, access: staff("payments.create"), handler: expenses.createExpense as never },
  deleteExpense: { schema: S.deleteExpenseSchema, access: admin, handler: expenses.deleteExpense as never },

  // ---- inventory & website media ----
  importHistoricalReviews: { schema: empty, access: staff("settings.manage"), handler: reviews.importHistoricalReviews as never },
  syncGoogleReviews: { schema: empty, access: staff("settings.manage"), handler: ((ctx: CommandContext) => reviews.syncGoogleReviews(ctx)) as never },
  setReviewHidden: { schema: reviews.setReviewHiddenSchema, access: staff("settings.manage"), handler: reviews.setReviewHidden as never },
  listGbpLocations: { schema: empty, access: staff("settings.manage"), handler: gbp.listGbpLocations as never },
  selectGbpLocation: { schema: S.selectGbpLocationSchema, access: staff("settings.manage"), handler: gbp.selectGbpLocation as never },
  disconnectGbp: { schema: empty, access: staff("settings.manage"), handler: gbp.disconnectGbp as never },
  getReviewSyncStatus: { schema: empty, access: staff("settings.manage"), handler: reviews.getReviewSyncStatus as never },
  upsertMediaItem: { schema: S.upsertMediaItemSchema, access: { kind: "user", roles: STAFF }, handler: media.upsertMediaItem as never },
  deleteMediaItem: { schema: S.deleteMediaItemSchema, access: { kind: "user", roles: STAFF }, handler: media.deleteMediaItem as never },
  updateEnquiry: { schema: pub.updateEnquirySchema, access: staff("customers.manage"), handler: pub.updateEnquiry as never },
  upsertRefurbishedListing: { schema: S.refurbishedListingSchema, access: { kind: "user", roles: STAFF }, handler: refurbished.upsertRefurbishedListing as never },
  setRefurbishedPublished: { schema: S.refurbishedPublishSchema, access: { kind: "user", roles: STAFF }, handler: refurbished.setRefurbishedPublished as never },
  deleteRefurbishedListing: { schema: S.refurbishedRefSchema, access: { kind: "user", roles: STAFF }, handler: refurbished.deleteRefurbishedListing as never },
  createInventoryItem: { schema: S.inventoryItemSchema, access: staff("inventory.manage"), handler: inventory.createInventoryItem as never },
  updateInventoryItem: { schema: S.updateInventoryItemSchema, access: staff("inventory.manage"), handler: inventory.updateInventoryItem as never },
  recordStockMovement: { schema: S.stockMovementSchema, access: staff("inventory.view"), handler: inventory.recordStockMovement as never },
  createSupplier: { schema: S.supplierSchema, access: staff("inventory.manage"), handler: inventory.createSupplier as never },

  // ---- attendance ----
  checkIn: { schema: S.checkInSchema, access: { kind: "user", roles: STAFF }, handler: attendance.checkIn as never },
  checkOut: { schema: empty, access: { kind: "user", roles: STAFF }, handler: attendance.checkOut as never },
  setMyAvailability: { schema: S.setAvailabilitySchema, access: { kind: "user", roles: STAFF }, handler: assignment.setMyAvailability as never },
  markAttendanceAbsent: { schema: S.attendanceAbsentSchema, access: admin, handler: attendance.markAttendanceAbsent as never },
  correctAttendance: { schema: S.attendanceCorrectionSchema, access: admin, handler: attendance.correctAttendance as never },
  requestLeave: { schema: S.leaveRequestSchema, access: { kind: "user", roles: STAFF }, handler: attendance.requestLeave as never },
  decideLeave: { schema: S.leaveDecisionSchema, access: staff("attendance.manage"), handler: attendance.decideLeave as never },
  requestLateArrival: { schema: S.lateArrivalRequestSchema, access: { kind: "user", roles: STAFF }, handler: attendance.requestLateArrival as never },
  decideLateArrival: { schema: S.lateArrivalDecisionSchema, access: admin, handler: attendance.decideLateArrival as never },


  // ---- system ----
  updateBusinessSettings: { schema: S.settingsUpdateSchema, access: { kind: "user", roles: STAFF }, handler: updateBusinessSettingsGuarded as never },
  generateBusinessReport: { schema: S.reportSchema, access: staff("reports.view"), handler: reports.generateBusinessReport as never },
  rebuildDashboardAggregates: { schema: empty, access: admin, handler: reports.rebuildDashboardAggregates as never },
};

export type CommandName = keyof typeof COMMANDS;

async function cancelBookingGuarded(ctx: CommandContext, input: z.output<typeof S.reasonedBookingSchema>) {
  const c = ctx.caller!;
  if (c.role === "dealer") throw forbidden();
  if (c.role === "staff" && !c.permissions.includes("bookings.update")) throw forbidden();
  return bookings.cancelBooking(ctx, input);
}

async function reviewSubmissionGuarded(ctx: CommandContext, input: z.output<typeof S.reviewSubmissionSchema>) {
  const c = ctx.caller!;
  if (c.role === "staff" && !c.permissions.includes("dealers.manage")) throw forbidden();
  return dealers.reviewDealerSubmission(ctx, input);
}

async function issueEstimateApprovalTokenGuarded(ctx: CommandContext, input: z.output<typeof S.issueEstimateApprovalTokenSchema>) {
  const c = ctx.caller!;
  if (c.role === "staff" && !c.permissions.includes("estimates.create") && !c.permissions.includes("estimates.approve")) throw forbidden();
  return services.issueEstimateApprovalToken(ctx, input);
}

async function revokeEstimateApprovalTokenGuarded(ctx: CommandContext, input: z.output<typeof S.revokeEstimateApprovalTokenSchema>) {
  const c = ctx.caller!;
  if (c.role === "staff" && !c.permissions.includes("estimates.create") && !c.permissions.includes("estimates.approve")) throw forbidden();
  return services.revokeEstimateApprovalToken(ctx, input);
}

async function updateBusinessSettingsGuarded(ctx: CommandContext, input: z.output<typeof S.settingsUpdateSchema>) {
  const c = ctx.caller!;
  if (c.role === "staff") {
    if (input.attendance !== undefined) {
      throw forbidden("Only an admin can change attendance policy settings.");
    }
    if (!c.permissions.includes("settings.manage")) throw forbidden();
  }
  return settings.updateBusinessSettings(ctx, input);
}

async function markNotificationRead(ctx: CommandContext, input: z.output<typeof S.notificationReadSchema>) {
  const ref = db().collection(COLLECTIONS.notifications).doc(input.notificationId);
  const snap = await ref.get();
  const c = ctx.caller!;
  if (!snap.exists || !(snap.get("recipientUid") === c.uid || (snap.get("recipientRole") === "admin" && c.role === "admin"))) throw new AppError("NOT_FOUND", "Notification not found.");
  await ref.update({ read: true });
  return { notificationId: input.notificationId };
}

export interface ExecuteOptions {
  idToken: string | null;
  ip: string | null;
  requestId: string;
  /** Process notifications created by the command before returning (default true). */
  processNotifications?: boolean;
}

/** Central command gateway used by the Next.js API and the Cloud Functions callable. */
export async function executeCommand(name: string, rawInput: unknown, opts: ExecuteOptions): Promise<unknown> {
  const def = Object.prototype.hasOwnProperty.call(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!def) throw new AppError("NOT_FOUND", "Unknown operation.");
  const started = Date.now();
  let caller: Caller | null = null;
  let token: Awaited<ReturnType<typeof users.verifyIdTokenStrict>> | null = null;

  if (opts.idToken) token = await users.verifyIdTokenStrict(opts.idToken);
  if (def.access.kind !== "public" && !token) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
  if (token && def.access.kind !== "token") caller = await users.loadCaller(token.uid);

  if (def.access.kind === "user") {
    if (!caller) throw new AppError("UNAUTHENTICATED", "Your account is not registered.");
    if (caller.status !== "active") {
      await writeSecurityEvent("inactive_account_blocked", { uid: caller.uid, status: caller.status, command: name });
      throw new AppError("ACCOUNT_INACTIVE", "Your account is not active. Contact the administrator.");
    }
    if (!def.access.roles.includes(caller.role)) {
      await writeSecurityEvent("role_denied", { uid: caller.uid, role: caller.role, command: name });
      throw forbidden();
    }
    if (def.access.permission && caller.role === "staff" && !can(caller, def.access.permission)) {
      await writeSecurityEvent("permission_denied", { uid: caller.uid, permission: def.access.permission, command: name });
      throw forbidden();
    }
  }

  const parsed = def.schema.safeParse(rawInput ?? {});
  if (!parsed.success) throw new AppError("VALIDATION_FAILED", "Some fields are invalid.", { fieldErrors: toFieldErrors(parsed.error) });

  const ctx: CommandContext = { caller: caller && caller.status === "active" ? caller : null, requestId: opts.requestId, ip: opts.ip, now: new Date() };
  const result = await def.handler(ctx, parsed.data as never, token);
  // Callers that can't run work after responding (tests, scripts) deliver messages inline.
  if (opts.processNotifications !== false) await runCommandSideEffects(name, started);
  return result;
}

/** Read-only / lookup commands never create notifications: skip the delivery sweep for them. */
const NO_SIDE_EFFECTS = new Set<string>([
  "trackByRepairId",
  "listInvoices",
  "getInvoiceShare",
  "listRefurbishedSales",
  "getEstimateByApprovalToken",
  "getInvitationByToken",
  "listInvitations",
  "getSlotAvailability",
  "getBootstrapStatus",
  "listPublicMedia",
  "listPublicProducts",
  "getPublicProduct",
  "recordProductEvent",
  "registerPushToken",
  "unregisterPushToken",
  "myPushDevices",
  "markNotificationRead",
  "getMyDigitalProfile",
  "listMyQrDesigns",
  "listGbpLocations",
  "searchCustomers",
  "getCustomerHistory",
  "getMoneySummary",
  "listCustomers",
  "listContent",
  "getCustomerLinks",
  "listOffers",
  "listPromotionRecipients",
  "getReviewSyncStatus",
  "logWhatsAppOpened",
  "getOrderBalance",
]);

/**
 * Deliver WhatsApp/push for everything a command just created. The HTTP gateway runs this AFTER
 * the response is sent (Next.js `after`), so saving never waits on Meta/FCM network calls.
 * Both steps are claim-based, so running them again (Cloud Function triggers) never duplicates.
 */
export async function runCommandSideEffects(name: string, sinceMs: number): Promise<void> {
  if (NO_SIDE_EFFECTS.has(name)) return;
  await push.deliverRecentPushes(sinceMs).catch(() => undefined);
}
