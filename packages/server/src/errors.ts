import type { ApiErrorCode } from "@lsc/shared-types";

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  VALIDATION_FAILED: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  ACCOUNT_INACTIVE: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID_TRANSITION: 409,
  BUSINESS_RULE: 422,
  NOT_CONFIGURED: 503,
  NOT_IMPLEMENTED: 501,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

/** Domain error with a stable code. Safe to expose unless code is INTERNAL. */
export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly rule?: string;
  readonly fieldErrors?: Record<string, string[]>;
  readonly expose: boolean;

  constructor(code: ApiErrorCode, message: string, opts?: { rule?: string; fieldErrors?: Record<string, string[]>; cause?: unknown; expose?: boolean }) {
    super(message, { cause: opts?.cause });
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.rule = opts?.rule;
    this.fieldErrors = opts?.fieldErrors;
    this.expose = opts?.expose ?? code !== "INTERNAL";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError || (typeof error === "object" && error !== null && (error as { name?: string }).name === "AppError" && "code" in error);
}

export function statusForCode(code: ApiErrorCode): number {
  return STATUS_BY_CODE[code];
}

export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error as AppError;
  return new AppError("INTERNAL", "An unexpected error occurred.", { cause: error, expose: false });
}

/** Throw a BUSINESS_RULE / INVALID_TRANSITION error from a @lsc/business-rules result. */
export function assertRule(result: { ok: true } | { ok: false; code: string; message: string }): void {
  if (!result.ok) {
    throw new AppError(result.code === "INVALID_TRANSITION" ? "INVALID_TRANSITION" : "BUSINESS_RULE", result.message, { rule: result.code });
  }
}

export const notFound = (what: string) => new AppError("NOT_FOUND", `${what} not found.`);
export const forbidden = (message = "You do not have permission to perform this action.") => new AppError("FORBIDDEN", message);
