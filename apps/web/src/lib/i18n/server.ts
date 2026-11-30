import "server-only";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, resolveLocale, type Locale } from "./config";
import { createTranslator } from "./translate";
import type { TFunction } from "./types";

export async function getServerLocale(): Promise<Locale> {
  const store = await cookies();
  return resolveLocale(store.get(LOCALE_COOKIE)?.value);
}

export async function getServerTranslator(): Promise<{ locale: Locale; t: TFunction }> {
  const locale = await getServerLocale();
  return { locale, t: createTranslator(locale) };
}
