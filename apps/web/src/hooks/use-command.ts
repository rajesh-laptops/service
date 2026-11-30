"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { ApiResponse } from "@lsc/shared-types";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { notifyApiError } from "@/lib/feedback/notify";
import { useI18n } from "@/lib/i18n/provider";

/**
 * Run a backend command with the signed-in user's token and report the REAL outcome:
 * a success toast only when the server confirmed success, otherwise a translated error.
 */
export function useCommand<TResult = unknown, TInput = unknown>(name: string, opts?: { success?: string | ((data: TResult) => string); silent?: boolean }) {
  const { getToken } = useAuth();
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const run = useCallback(
    async (input: TInput): Promise<ApiResponse<TResult>> => {
      setPending(true);
      try {
        const res = await runCommand<TResult>(name, input, await getToken());
        if (res.ok) {
          const msg = typeof opts?.success === "function" ? opts.success(res.data) : opts?.success;
          if (msg && !opts?.silent) toast.success(msg);
        } else if (!opts?.silent) notifyApiError(t, res.error);
        return res;
      } finally {
        setPending(false);
      }
    },
    [name, getToken, t, opts],
  );
  return { run, pending };
}
