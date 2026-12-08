import type { Locale } from "./config";
import en from "./locales/en/common.json";
import type { Dictionary } from "./types";

/** English ships with the app (fallback); Telugu and Hindi are downloaded only when used. */
export const EN: Dictionary = en;

export async function loadDictionary(locale: Locale): Promise<Dictionary> {
  if (locale === "te") return (await import("./locales/te/common.json")).default as Dictionary;
  if (locale === "hi") return (await import("./locales/hi/common.json")).default as Dictionary;
  return EN;
}
