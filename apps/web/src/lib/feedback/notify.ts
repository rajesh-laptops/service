"use client";

import { toast } from "sonner";
import type { ApiError } from "@lsc/shared-types";
import type { TFunction, TranslationKey } from "@/lib/i18n/types";

/**
 * Report an API failure honestly. Error codes map to translated, user-facing explanations;
 * the request id is included for support.
 */
export function notifyApiError(t: TFunction, error: ApiError, title?: string): void {
  const key = `errors.${error.code}` as TranslationKey;
  toast.error(title ?? t("forms.submitBlocked"), {
    description:
      t(key) +
      (error.requestId ? ` (${t("errors.reference", { id: error.requestId.slice(0, 8) })})` : ""),
  });
}
