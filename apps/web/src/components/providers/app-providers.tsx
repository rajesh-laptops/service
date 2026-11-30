"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@/components/feedback/toast-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DemoModeProvider } from "@/features/demo/demo-mode";
import type { Locale } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/provider";
import { ThemeProvider } from "./theme-provider";

export function AppProviders({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <DemoModeProvider>
          <TooltipProvider delayDuration={250}>
            {children}
            <ToastProvider />
          </TooltipProvider>
        </DemoModeProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
