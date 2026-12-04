"use client";

import { toast } from "sonner";
import type { ApiError } from "@lsc/shared-types";
import type { TFunction, TranslationKey } from "@/lib/i18n/types";

/**
 * Report an API failure honestly. Error codes map to translated, user-facing explanations;
 * the request id is included for support.
 */
/**
 * Error codes whose server message is written for end users and says exactly what went wrong
 * (e.g. "You have already checked in today", "An account with this email already exists").
 * Other codes (INTERNAL, NOT_CONFIGURED, auth, rate limits) keep the generic translated text so
 * no technical detail is ever shown.
 */
const SPECIFIC_MESSAGE_CODES = new Set(["CONFLICT", "BUSINESS_RULE", "NOT_FOUND", "VALIDATION_FAILED", "FORBIDDEN"]);
const GENERIC_SERVER_MESSAGES = new Set(["", "Some fields are invalid.", "An unexpected error occurred.", "Validation failed.", "Invalid input."]);

/** The most precise safe message for an API error. */
export function apiErrorText(t: TFunction, error: ApiError): string {
  const generic = t(`errors.${error.code}` as TranslationKey);
  const message = (error.message ?? "").trim();
  if (SPECIFIC_MESSAGE_CODES.has(error.code) && !GENERIC_SERVER_MESSAGES.has(message) && message.length <= 240) return message;
  return generic;
}

export function notifyApiError(t: TFunction, error: ApiError, title?: string): void {
  toast.error(title ?? t("forms.submitBlocked"), {
    description:
      apiErrorText(t, error) +
      (error.requestId ? ` (${t("errors.reference", { id: error.requestId.slice(0, 8) })})` : ""),
  });
}
