import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale } from "@lsc/constants";

export { DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale };

/** Cookie (read during SSR so the first paint is already in the right language). */
export const LOCALE_COOKIE = "lsc-locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Native names are shown in the switcher so users can find their language. */
export const LOCALE_NATIVE_NAMES: Record<Locale, string> = {
  en: "English",
  te: "తెలుగు",
  hi: "हिन्दी",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function resolveLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
