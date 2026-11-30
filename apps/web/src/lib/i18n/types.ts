import type en from "./locales/en/common.json";

export type Dictionary = typeof en;

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Every valid translation key, derived from the English dictionary (compile-time checked). */
export type TranslationKey = Leaves<Dictionary>;

export type TranslationValues = Record<string, string | number>;

export type TFunction = (key: TranslationKey, values?: TranslationValues) => string;
