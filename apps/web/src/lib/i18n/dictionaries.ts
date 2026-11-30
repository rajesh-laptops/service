import type { Locale } from "./config";
import type { Dictionary } from "./types";
import en from "./locales/en/common.json";
import hi from "./locales/hi/common.json";
import te from "./locales/te/common.json";

/**
 * All dictionaries are bundled (they are small) so switching language is instant and works
 * offline in the PWA. `satisfies Dictionary` makes the compiler reject a locale file whose
 * structure drifts from English.
 */
export const dictionaries = {
  en,
  te: te satisfies Dictionary,
  hi: hi satisfies Dictionary,
} as const satisfies Record<Locale, Dictionary>;

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}
