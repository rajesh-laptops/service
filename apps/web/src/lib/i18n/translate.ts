import { DEFAULT_LOCALE, type Locale } from "./config";
import { getDictionary } from "./dictionaries";
import { translateMaybeWith, translatorFor } from "./translate-core";
import type { TFunction } from "./types";

export { interpolate, lookup } from "./translate-core";

/** Translate with English fallback (all dictionaries — server side and tests). */
export function createTranslator(locale: Locale): TFunction {
  return translatorFor(locale, getDictionary(locale), getDictionary(DEFAULT_LOCALE));
}

/** Translate a runtime string (e.g. a validation message key from Zod) if it is a known key. */
export function translateMaybe(t: TFunction, maybeKey: string | undefined, locale: Locale): string | undefined {
  return translateMaybeWith(t, maybeKey, getDictionary(locale), getDictionary(DEFAULT_LOCALE));
}
