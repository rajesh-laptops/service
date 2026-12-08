"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@/components/feedback/toast-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/features/auth/auth-provider";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { I18nProvider } from "@/lib/i18n/provider";
import { ThemeProvider } from "./theme-provider";

export function AppProviders({ locale, messages, children }: { locale: Locale; messages?: Dictionary | null; children: ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale} initialMessages={messages}>
        <AuthProvider>
          <TooltipProvider delayDuration={250}>
            {children}
            <ToastProvider />
          </TooltipProvider>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
