import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import type { ApiResponse } from "@lsc/shared-types";
import { toFieldErrors } from "@lsc/validation";
import { AppError, toAppError } from "@/lib/errors";
import { createLogger } from "@/lib/logging";

const log = createLogger("api");

export function newRequestId(): string {
  return crypto.randomUUID();
}

export function ok<T>(
  data: T,
  init?: { status?: number; requestId?: string },
): NextResponse<ApiResponse<T>> {
  return NextResponse.json(
    { ok: true, data, requestId: init?.requestId },
    { status: init?.status ?? 200, headers: noStore(init?.requestId) },
  );
}

export function fail(error: AppError, requestId?: string): NextResponse<ApiResponse<never>> {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: error.code,
        message: error.expose ? error.message : "An unexpected error occurred.",
        fieldErrors: error.fieldErrors,
        requestId,
      },
    },
    { status: error.status, headers: noStore(requestId) },
  );
}

function noStore(requestId?: string): HeadersInit {
  return {
    "Cache-Control": "no-store",
    ...(requestId ? { "X-Request-Id": requestId } : {}),
  };
}

type Handler<Ctx> = (req: Request, ctx: Ctx & { requestId: string }) => Promise<Response>;

/**
 * Wrap a route handler with request ids, structured logging and centralized error mapping.
 * Every API route returns the shared `ApiResponse<T>` envelope.
 */
export function withApiHandler<Ctx = unknown>(name: string, handler: Handler<Ctx>) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    const requestId = req.headers.get("x-request-id") ?? newRequestId();
    const started = Date.now();
    try {
      const res = await handler(req, { ...ctx, requestId });
      log.info("request.completed", {
        route: name,
        method: req.method,
        status: res.status,
        ms: Date.now() - started,
        requestId,
      });
      return res;
    } catch (error) {
      const appError = toAppError(error);
      const logFn = appError.status >= 500 ? log.error : log.warn;
      logFn("request.failed", {
        route: name,
        method: req.method,
        code: appError.code,
        status: appError.status,
        ms: Date.now() - started,
        requestId,
        error: appError.status >= 500 ? (appError.cause ?? appError) : appError.message,
      });
      return fail(appError, requestId);
    }
  };
}

/** Parse and validate a JSON body against a Zod schema, throwing VALIDATION_FAILED. */
export async function parseJsonBody<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new AppError("VALIDATION_FAILED", "Request body must be valid JSON.");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new AppError("VALIDATION_FAILED", "Request validation failed.", {
      fieldErrors: toFieldErrors(result.error),
    });
  }
  return result.data;
}
