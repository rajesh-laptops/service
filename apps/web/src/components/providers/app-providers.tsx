"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@/components/feedback/toast-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/features/auth/auth-provider";
import type { Locale } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/provider";
import { ThemeProvider } from "./theme-provider";

export function AppProviders({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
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
