"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, resolveLocale, type Locale } from "./config";
import { EN, loadDictionary } from "./client-dictionaries";
import { translateMaybeWith, translatorFor } from "./translate-core";
import type { Dictionary, TFunction } from "./types";

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: TFunction;
  /** Translate a string that may be a translation key (e.g. Zod error messages). */
  tm: (maybeKey: string | undefined) => string | undefined;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const LOCALE_STORAGE_KEY = "lsc-locale";

export function persistLocale(locale: Locale): void {
  const isHttps = typeof window !== "undefined" && window.location.protocol === "https:";
  const attrs = isHttps ? "samesite=none; secure" : "samesite=lax";
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; ${attrs}`;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage can be unavailable (private mode); the cookie is the source of truth.
  }
}

export function I18nProvider({
  initialLocale,
  initialMessages,
  children,
}: {
  initialLocale: Locale;
  /** The active non-English dictionary, sent once by the server so the first paint is translated. */
  initialMessages?: Dictionary | null;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(resolveLocale(initialLocale));
  const [messages, setMessages] = useState<Partial<Record<Locale, Dictionary>>>(() => ({
    en: EN,
    ...(initialMessages && initialLocale !== "en" ? { [resolveLocale(initialLocale)]: initialMessages } : {}),
  }));

  const router = useRouter();
  const setLocale = useCallback(
    (next: Locale) => {
      const resolved = resolveLocale(next);
      // Download the language first (only Telugu/Hindi), then switch — no flash of missing text.
      void loadDictionary(resolved).then((dict) => {
        setMessages((m) => (m[resolved] ? m : { ...m, [resolved]: dict }));
        setLocaleState(resolved);
      });
      persistLocale(resolved);
      if (typeof document !== "undefined") {
        document.documentElement.lang = resolved;
      }
      // Server-rendered pages (public site, metadata) read the locale cookie, so re-render them.
      router.refresh();
    },
    [router],
  );

  useEffect(() => {
    const syncFromStorage = () => {
      try {
        const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        if (!saved) return;
        const resolved = resolveLocale(saved);
        if (resolved === locale) return;
        void loadDictionary(resolved).then((dict) => {
          setMessages((m) => (m[resolved] ? m : { ...m, [resolved]: dict }));
          setLocaleState((curr) => {
            if (curr === resolved) return curr;
            persistLocale(resolved);
            router.refresh();
            return resolved;
          });
        });
      } catch {
        // Ignore storage access errors in private browsing.
      }
    };

    const rafId = window.requestAnimationFrame(syncFromStorage);
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCALE_STORAGE_KEY) syncFromStorage();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("storage", onStorage);
    };
  }, [router, locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => {
    const dict = messages[locale] ?? EN;
    const t = translatorFor(locale, dict, EN);
    return { locale, setLocale, t, tm: (k) => translateMaybeWith(t, k, dict, EN) };
  }, [locale, messages, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>.");
  return ctx;
}

/** Shorthand used by most components. */
export function useTranslation(): TFunction {
  return useI18n().t;
}
