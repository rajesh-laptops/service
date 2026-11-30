import {
  BarChart3Icon,
  BotIcon,
  CalendarCheck2Icon,
  CalendarDaysIcon,
  ClipboardListIcon,
  FileTextIcon,
  HistoryIcon,
  IndianRupeeIcon,
  LayoutDashboardIcon,
  MessageCircleIcon,
  MessagesSquareIcon,
  PackageIcon,
  SettingsIcon,
  StoreIcon,
  UserCheckIcon,
  UsersIcon,
  UserCogIcon,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@/lib/i18n/types";

export type NavGroupKey =
  "main" | "operations" | "business" | "communication" | "insights" | "system";

export interface NavItem {
  id: string;
  href: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  /** Roadmap phase in which the module becomes functional; undefined = available now. */
  phase?: number;
}

export interface NavGroup {
  key: NavGroupKey;
  labelKey: TranslationKey;
  items: NavItem[];
}

export const ADMIN_HOME = "/admin/dashboard";

export const ADMIN_NAVIGATION: NavGroup[] = [
  {
    key: "main",
    labelKey: "nav.groups.main",
    items: [
      {
        id: "dashboard",
        href: "/admin/dashboard",
        labelKey: "nav.items.dashboard",
        icon: LayoutDashboardIcon,
      },
    ],
  },
  {
    key: "operations",
    labelKey: "nav.groups.operations",
    items: [
      {
        id: "bookings",
        href: "/admin/bookings",
        labelKey: "nav.items.bookings",
        icon: CalendarCheck2Icon,
      },
      {
        id: "services",
        href: "/admin/services",
        labelKey: "nav.items.services",
        icon: ClipboardListIcon,
      },
      {
        id: "customers",
        href: "/admin/customers",
        labelKey: "nav.items.customers",
        icon: UsersIcon,
      },
      {
        id: "calendar",
        href: "/admin/calendar",
        labelKey: "nav.items.calendar",
        icon: CalendarDaysIcon,
        phase: 3,
      },
    ],
  },
  {
    key: "business",
    labelKey: "nav.groups.business",
    items: [
      { id: "staff", href: "/admin/staff", labelKey: "nav.items.staff", icon: UserCogIcon },
      { id: "dealers", href: "/admin/dealers", labelKey: "nav.items.dealers", icon: StoreIcon },
      {
        id: "attendance",
        href: "/admin/attendance",
        labelKey: "nav.items.attendance",
        icon: UserCheckIcon,
        phase: 5,
      },
      {
        id: "finance",
        href: "/admin/finance",
        labelKey: "nav.items.finance",
        icon: IndianRupeeIcon,
        phase: 5,
      },
      {
        id: "inventory",
        href: "/admin/inventory",
        labelKey: "nav.items.inventory",
        icon: PackageIcon,
        phase: 5,
      },
    ],
  },
  {
    key: "communication",
    labelKey: "nav.groups.communication",
    items: [
      {
        id: "whatsapp",
        href: "/admin/whatsapp",
        labelKey: "nav.items.whatsapp",
        icon: MessageCircleIcon,
      },
      {
        id: "whatsappInbox",
        href: "/admin/whatsapp/inbox",
        labelKey: "nav.items.whatsappInbox",
        icon: MessagesSquareIcon,
      },
      {
        id: "templates",
        href: "/admin/whatsapp/templates",
        labelKey: "nav.items.templates",
        icon: FileTextIcon,
      },
      {
        id: "automation",
        href: "/admin/whatsapp/automation",
        labelKey: "nav.items.automation",
        icon: BotIcon,
      },
    ],
  },
  {
    key: "insights",
    labelKey: "nav.groups.insights",
    items: [
      {
        id: "reports",
        href: "/admin/reports",
        labelKey: "nav.items.reports",
        icon: BarChart3Icon,
        phase: 6,
      },
      {
        id: "activityLogs",
        href: "/admin/activity-logs",
        labelKey: "nav.items.activityLogs",
        icon: HistoryIcon,
        phase: 3,
      },
    ],
  },
  {
    key: "system",
    labelKey: "nav.groups.system",
    items: [
      {
        id: "settings",
        href: "/admin/settings",
        labelKey: "nav.items.settings",
        icon: SettingsIcon,
      },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = ADMIN_NAVIGATION.flatMap((g) => g.items);

/** Longest-prefix match so /admin/whatsapp/inbox activates "WhatsApp Inbox", not "WhatsApp Center". */
export function findActiveNavItem(pathname: string): NavItem | undefined {
  let best: NavItem | undefined;
  for (const item of ALL_NAV_ITEMS) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.href.length) best = item;
    }
  }
  return best;
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return findActiveNavItem(pathname)?.id === item.id;
}
