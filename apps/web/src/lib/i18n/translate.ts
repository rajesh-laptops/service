import { createLogger } from "@/lib/logging";
import { DEFAULT_LOCALE, type Locale } from "./config";
import { getDictionary } from "./dictionaries";
import type { TFunction, TranslationKey, TranslationValues } from "./types";

const log = createLogger("i18n");

export function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

export function interpolate(template: string, values?: TranslationValues): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

/** Translate with English fallback. A missing key returns the key itself (visible in QA). */
export function createTranslator(locale: Locale): TFunction {
  const dict = getDictionary(locale);
  const fallback = getDictionary(DEFAULT_LOCALE);
  return (key: TranslationKey, values?: TranslationValues) => {
    const value = lookup(dict, key) ?? lookup(fallback, key);
    if (value === undefined) {
      log.warn("missing_translation", { key, locale });
      return key;
    }
    return interpolate(value, values);
  };
}

/** Translate a runtime string (e.g. a validation message key from Zod) if it is a known key. */
export function translateMaybe(
  t: TFunction,
  maybeKey: string | undefined,
  locale: Locale,
): string | undefined {
  if (!maybeKey) return undefined;
  const known =
    lookup(getDictionary(locale), maybeKey) ?? lookup(getDictionary(DEFAULT_LOCALE), maybeKey);
  return known !== undefined ? t(maybeKey as TranslationKey) : maybeKey;
}
