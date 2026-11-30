"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { ApiResponse } from "@lsc/shared-types";
import { notifyApiError } from "@/lib/feedback/notify";
import { useTranslation } from "@/lib/i18n/provider";

/**
 * Submit to an API and report the REAL outcome: success toast only on `ok: true`,
 * otherwise a translated error (e.g. 401 → "Sign-in required … not saved").
 */
export function useApiSubmit<TInput, TResult>(
  send: (input: TInput) => Promise<ApiResponse<TResult>>,
  opts: { successMessage: string; onSuccess?: (data: TResult) => void },
) {
  const t = useTranslation();
  const [submitting, setSubmitting] = useState(false);
  const submit = async (input: TInput) => {
    setSubmitting(true);
    try {
      const res = await send(input);
      if (res.ok) {
        toast.success(opts.successMessage);
        opts.onSuccess?.(res.data);
      } else {
        notifyApiError(t, res.error);
      }
      return res;
    } finally {
      setSubmitting(false);
    }
  };
  return { submit, submitting };
}
