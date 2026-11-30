export const SESSION_COOKIE = "__session";
/** Firebase session cookies may last up to 14 days; we use 5 days. */
export const SESSION_MAX_AGE_SECONDS = 5 * 24 * 60 * 60;

export const PORTAL_HOME = {
  admin: "/admin/dashboard",
  staff: "/staff/dashboard",
  dealer: "/dealer/dashboard",
  // Customers have no account area; any legacy customer session is sent to tracking.
  customer: "/track",
} as const;
