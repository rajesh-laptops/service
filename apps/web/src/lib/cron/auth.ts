import "server-only";
import { timingSafeEqual } from "node:crypto";
import { AppError } from "@lsc/server";

type Env = Record<string, string | undefined>;

/**
 * Authorize scheduled cron HTTP routes using `Authorization: Bearer <CRON_SECRET>`.
 * Rejects cleanly when `CRON_SECRET` is unconfigured or when the bearer token does not match.
 */
export function verifyCronAuth(req: Request, env: Env = process.env): void {
  const expected = env.CRON_SECRET?.trim();
  if (!expected) {
    throw new AppError("NOT_CONFIGURED", "CRON_SECRET is not configured on the server.");
  }
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    throw new AppError("UNAUTHENTICATED", "Missing cron authorization token.");
  }
  const a = Buffer.from(token, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new AppError("FORBIDDEN", "Invalid cron authorization token.");
  }
}
