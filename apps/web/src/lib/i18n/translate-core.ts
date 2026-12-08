import { createLogger } from "@/lib/logging";
import type { Locale } from "./config";
import type { Dictionary, TFunction, TranslationKey, TranslationValues } from "./types";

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

/** Translator over a given dictionary with an English fallback. A missing key returns the key. */
export function translatorFor(locale: Locale, dict: Dictionary, fallback: Dictionary): TFunction {
  return (key: TranslationKey, values?: TranslationValues) => {
    const value = lookup(dict, key) ?? lookup(fallback, key);
    if (value === undefined) {
      log.warn("missing_translation", { key, locale });
      return key;
    }
    return interpolate(value, values);
  };
}

/** Translate a runtime string (e.g. a Zod message key) if it is a known key. */
export function translateMaybeWith(t: TFunction, maybeKey: string | undefined, dict: Dictionary, fallback: Dictionary): string | undefined {
  if (!maybeKey) return undefined;
  const known = lookup(dict, maybeKey) ?? lookup(fallback, maybeKey);
  return known !== undefined ? t(maybeKey as TranslationKey) : maybeKey;
}
