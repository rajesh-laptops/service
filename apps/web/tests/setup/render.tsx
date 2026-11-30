import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DemoModeProvider } from "@/features/demo/demo-mode";
import type { Locale } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/provider";
import { Toaster } from "sonner";

export function Providers({
  children,
  locale = "en",
  demo = false,
}: {
  children: ReactNode;
  locale?: Locale;
  demo?: boolean;
}) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <DemoModeProvider available={demo}>
          <TooltipProvider delayDuration={0}>
            {children}
            <Toaster />
          </TooltipProvider>
        </DemoModeProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export function renderWithProviders(
  ui: ReactElement,
  opts?: { locale?: Locale; demo?: boolean } & Omit<RenderOptions, "wrapper">,
) {
  const { locale, demo, ...rest } = opts ?? {};
  return render(ui, {
    wrapper: ({ children }) => (
      <Providers locale={locale} demo={demo}>
        {children}
      </Providers>
    ),
    ...rest,
  });
}
