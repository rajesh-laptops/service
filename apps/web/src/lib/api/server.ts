import "server-only";
import { NextResponse } from "next/server";
import type { ApiResponse } from "@lsc/shared-types";
import { toAppError, type AppError } from "@lsc/server";
import { createLogger } from "@/lib/logging";

const log = createLogger("api");

export function newRequestId(): string {
  return crypto.randomUUID();
}

const headers = (requestId: string) => ({ "Cache-Control": "no-store", "X-Request-Id": requestId });

export function ok<T>(data: T, requestId: string, status = 200) {
  return NextResponse.json<ApiResponse<T>>({ ok: true, data, requestId }, { status, headers: headers(requestId) });
}

export function fail(error: AppError, requestId: string) {
  return NextResponse.json<ApiResponse<never>>(
    {
      ok: false,
      error: {
        code: error.code,
        message: error.expose ? error.message : "An unexpected error occurred.",
        rule: error.rule,
        fieldErrors: error.fieldErrors,
        requestId,
      },
    },
    { status: error.status, headers: headers(requestId) },
  );
}

/** Map anything thrown to the shared envelope with structured logging (internal details never leak). */
export function handleError(error: unknown, route: string, requestId: string) {
  const e = toAppError(error);
  if (e.code === "NOT_CONFIGURED" || e.code === "NOT_IMPLEMENTED") {
    log.warn("request.unavailable", { route, code: e.code, requestId });
  } else if (e.status >= 500) {
    log.error("request.failed", { route, code: e.code, requestId, error: e.cause ?? e });
  } else {
    log.warn("request.rejected", { route, code: e.code, rule: e.rule, requestId });
  }
  return fail(e, requestId);
}

export function clientIp(req: Request): string | null {
  return (
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    null
  );
}

export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization");
  return h?.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() || null : null;
}
