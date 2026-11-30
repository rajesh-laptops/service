import type { ApiErrorCode } from "@lsc/shared-types";

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  VALIDATION_FAILED: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  NOT_CONFIGURED: 503,
  NOT_IMPLEMENTED: 501,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  INVALID_TRANSITION: 409,
  ACCOUNT_INACTIVE: 403,
  BUSINESS_RULE: 422,
};

/** Domain error carrying a stable code that maps to an HTTP status and an i18n key. */
export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly fieldErrors?: Record<string, string[]>;
  readonly expose: boolean;

  constructor(
    code: ApiErrorCode,
    message: string,
    opts?: { fieldErrors?: Record<string, string[]>; cause?: unknown; expose?: boolean },
  ) {
    super(message, { cause: opts?.cause });
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.fieldErrors = opts?.fieldErrors;
    // Internal errors never expose their message to clients.
    this.expose = opts?.expose ?? code !== "INTERNAL";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function statusForCode(code: ApiErrorCode): number {
  return STATUS_BY_CODE[code];
}

/** Normalize anything thrown into an AppError. */
export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;
  return new AppError("INTERNAL", "An unexpected error occurred.", { cause: error, expose: false });
}
