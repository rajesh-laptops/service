import { executeCommand } from "@lsc/server";
import { bearer, clientIp, handleError, newRequestId, ok } from "@/lib/api/server";
import { createLogger } from "@/lib/logging";
import { invalidatePublicCache, revalidatePublicRoutes } from "@/lib/public/cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Allow transactional commands to finish; push delivery is disabled.
export const maxDuration = 60;
const log = createLogger("command");

const CACHE_INVALIDATION: Record<string, string[]> = {
  updateBusinessSettings: ["public:profile"],
  upsertRefurbishedListing: ["public:refurbished"],
  deleteRefurbishedListing: ["public:refurbished"],
  setRefurbishedPublished: ["public:refurbished"],
  recordRefurbishedSale: ["public:refurbished"],
  cancelRefurbishedSale: ["public:refurbished"],
  upsertMediaItem: ["public:media"],
  deleteMediaItem: ["public:media"],
  setReviewHidden: ["public:reviews"],
  syncGoogleReviews: ["public:reviews"],
  importHistoricalReviews: ["public:reviews"],
  // Dealer laptop catalogue: anything that can change what is publicly listed.
  saveDealerProduct: ["public:laptops"],
  reviewDealerProduct: ["public:laptops"],
  setDealerProductPublication: ["public:laptops"],
  setDealerProductAvailability: ["public:laptops"],
  archiveDealerProduct: ["public:laptops"],
  updateDealer: ["public:laptops"],
  saveBlogPost: ["public:blog"],
  setBlogPostStatus: ["public:blog"],
  deleteBlogPost: ["public:blog"],
  // Approval workflow touches any content type, so refresh every public content cache.
  reviewContent: ["public:blog", "public:media", "public:refurbished", "public:posts"],
  setContentPublished: ["public:blog", "public:media", "public:refurbished", "public:posts"],
  saveSitePost: ["public:posts"],
  deleteSitePost: ["public:posts"],
};

/**
 * Single authenticated gateway for every backend operation. Identity comes only from the verified
 * Firebase ID token in the Authorization header; role/permission/ownership/state checks happen in
 * @lsc/server. The command name is validated against the registry.
 */
export async function POST(req: Request, { params }: { params: Promise<{ command: string }> }) {
  const requestId = req.headers.get("x-request-id") ?? newRequestId();
  const { command } = await params;
  const started = Date.now();
  try {
    const body = await req.json().catch(() => ({}));
    // In-app notifications are written transactionally; no background push delivery.
    const data = await executeCommand(command, body, { idToken: bearer(req), ip: clientIp(req), requestId, processNotifications: false });
    const keysToInvalidate = CACHE_INVALIDATION[command];
    if (keysToInvalidate) {
      invalidatePublicCache(keysToInvalidate);
      revalidatePublicRoutes(keysToInvalidate);
    }
    log.info("command.ok", { command, ms: Date.now() - started, requestId });
    return ok(data, requestId);
  } catch (error) {
    return handleError(error, `command:${command}`, requestId);
  }
}
