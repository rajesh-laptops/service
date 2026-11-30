import type { TranslationKey } from "@/lib/i18n/types";
import { ADMIN_HOME, findActiveNavItem } from "./navigation";
import { WHATSAPP_SECTIONS } from "./whatsapp";
import { SETTINGS_SECTIONS } from "./settings";

export interface Crumb {
  labelKey: TranslationKey;
  /** Raw text (e.g. a record id) used instead of a translation key. */
  text?: string;
  href?: string;
}

/** Derive breadcrumbs from the pathname using the navigation and section registries. */
export function buildBreadcrumbs(pathname: string): Crumb[] {
  const crumbs: Crumb[] = [{ labelKey: "nav.admin", href: ADMIN_HOME }];
  const item = findActiveNavItem(pathname);
  if (!item) return crumbs;
  crumbs.push({ labelKey: item.labelKey, href: item.href });

  const rest = pathname.slice(item.href.length).split("/").filter(Boolean);
  const segment = rest[0];
  if (!segment) return crumbs;

  if (item.id === "whatsapp") {
    const section = WHATSAPP_SECTIONS.find((s) => s.slug === segment);
    if (section) crumbs.push({ labelKey: section.labelKey, href: `${item.href}/${segment}` });
  } else if (item.id === "settings") {
    const section = SETTINGS_SECTIONS.find((s) => s.slug === segment);
    if (section) crumbs.push({ labelKey: section.labelKey, href: `${item.href}/${segment}` });
  } else if (item.id === "customers") {
    crumbs.push({ labelKey: "customers.profileTitle", href: `${item.href}/${segment}` });
  }
  return crumbs;
}
