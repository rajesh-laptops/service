export { executeCommand, COMMANDS, type CommandName, type ExecuteOptions } from "./commands";
export { AppError, isAppError, toAppError, statusForCode } from "./errors";
export { db, adminAuth, getAdminApp, isAdminConfigured, diagnoseAdminConfig, resolveAdminCredentials, EMULATOR_PROJECT_ID } from "./firebase";
export type { Caller, CommandContext } from "./context";
export { loadCaller, verifyIdTokenStrict, bootstrapFirstAdmin, getBootstrapStatus, probeFirebaseAdmin, syncClaims } from "./modules/users";
export { getInvoicePdf, getAuthorizedInvoicePdf } from "./modules/finance";
export { isActiveDealerWithPermission } from "./modules/dealers";
export { rebuildDashboardAggregates } from "./modules/reports";
export { processNotificationJob, sweepNotificationJobs, enqueueApprovalReminders } from "./notifications/processor";
export { processWhatsAppWebhook, markWebhookVerified, getVerifyToken, getAppSecret, getWhatsAppStatus, selectApprovedTemplate } from "./whatsapp/service";
export { verifyMetaSignature, verifySubscription } from "./whatsapp/signature";
export { setWhatsAppProvider, MetaCloudProvider, type WhatsAppProvider, type SendResult } from "./whatsapp/provider";
export { readWhatsAppConfig, whatsappPublicStatus, isSendConfigured } from "./whatsapp/config";
export { DEFAULT_TEMPLATES } from "./whatsapp/defaults";
export { DEFAULT_SETTINGS, getSettings } from "./settings";
export { getPublicBusinessProfile } from "./modules/settings";
export { listPublicMedia } from "./modules/media";
export { generateRepairId, randomToken, sha256 } from "./crypto";
export { listPublicRefurbished } from "./modules/refurbished";
export { renderInvoicePdf } from "./pdf/invoice";
export { listPublicReviews, syncGoogleReviews, historicalReviews, type PublicReview } from "./reviews/service";
export { parseReviewsText, reviewFingerprint, type ParsedReview } from "./reviews/parse";
export { cleanupExpiredRateLimits } from "./ratelimit";
export { computeApprovalTokenExpiry, buildApprovalUrl, APPROVAL_TOKEN_TTL_MS } from "./modules/services";
export {
  computeEffectiveInvitationStatus,
  buildInviteUrl,
  DEFAULT_INVITE_TTL_HOURS,
  sanitizeDealerPermissions,
  hasDealerPermission,
} from "./modules/invitations";
