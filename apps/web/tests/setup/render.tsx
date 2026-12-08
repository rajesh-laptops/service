import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { I18nProvider } from "@/lib/i18n/provider";
import { Toaster } from "sonner";

export function Providers({
  children,
  locale = "en",
}: {
  children: ReactNode;
  locale?: Locale;
}) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale} initialMessages={locale === "en" ? null : getDictionary(locale)}>
          <TooltipProvider delayDuration={0}>
            {children}
            <Toaster />
          </TooltipProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export function renderWithProviders(
  ui: ReactElement,
  opts?: { locale?: Locale } & Omit<RenderOptions, "wrapper">,
) {
  const { locale, ...rest } = opts ?? {};
  return render(ui, {
    wrapper: ({ children }) => (
      <Providers locale={locale}>
        {children}
      </Providers>
    ),
    ...rest,
  });
}
