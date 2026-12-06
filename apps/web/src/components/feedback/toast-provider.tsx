"use client";

import { Toaster } from "sonner";
import { useTheme } from "@/components/providers/theme-provider";

/**
 * Toasts communicate the REAL outcome of an action. Never call `toast.success` unless the
 * operation actually succeeded (see src/lib/feedback/notify.ts).
 */
export function ToastProvider() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      theme={resolvedTheme}
      position="bottom-right"
      mobileOffset={{ bottom: "calc(5rem + env(safe-area-inset-bottom))" }}
      closeButton
      richColors
      toastOptions={{
        className: "font-sans text-sm rounded-lg border border-border shadow-elevated",
        duration: 5000,
      }}
    />
  );
}
