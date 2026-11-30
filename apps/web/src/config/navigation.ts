import {
  BarChart3Icon,
  BellRingIcon,
  BotIcon,
  CalendarCheck2Icon,
  CalendarDaysIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  FileTextIcon,
  FlaskConicalIcon,
  HistoryIcon,
  HomeIcon,
  IndianRupeeIcon,
  KeyRoundIcon,
  LaptopIcon,
  LayoutDashboardIcon,
  MessageCircleIcon,
  MessagesSquareIcon,
  PackageIcon,
  ReceiptIcon,
  ScaleIcon,
  SendIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StethoscopeIcon,
  StoreIcon,
  UserCheckIcon,
  UserCircleIcon,
  UserCogIcon,
  UsersIcon,
  WalletIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import type { Permission, UserRole } from "@lsc/constants";
import type { TranslationKey } from "@/lib/i18n/types";

export type Portal = "admin" | "staff" | "dealer" | "customer";

export interface NavItem {
  id: string;
  href: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  /** Staff only see items they hold the permission for (usability only — the server enforces). */
  permission?: Permission;
}

export interface NavGroup {
  key: string;
  labelKey: TranslationKey;
  items: NavItem[];
}

const g = (key: string, items: NavItem[]): NavGroup => ({ key, labelKey: `nav.groups.${key}` as TranslationKey, items });
const i = (id: string, href: string, icon: LucideIcon, permission?: Permission): NavItem => ({ id, href, icon, labelKey: `nav.items.${id}` as TranslationKey, permission });

export const NAVIGATION: Record<Portal, NavGroup[]> = {
  admin: [
    g("main", [i("dashboard", "/admin/dashboard", LayoutDashboardIcon, "dashboard.view")]),
    g("operations", [
      i("bookings", "/admin/bookings", CalendarCheck2Icon, "bookings.view"),
      i("services", "/admin/services", ClipboardListIcon, "services.viewAll"),
      i("customers", "/admin/customers", UsersIcon, "customers.view"),
      i("calendar", "/admin/calendar", CalendarDaysIcon, "bookings.view"),
      i("estimates", "/admin/estimates", FileTextIcon, "services.viewAll"),
    ]),
    g("business", [
      i("staff", "/admin/staff", UserCogIcon, "staff.view"),
      i("dealers", "/admin/dealers", StoreIcon, "dealers.view"),
      i("attendance", "/admin/attendance", UserCheckIcon, "attendance.manage"),
      i("payments", "/admin/payments", IndianRupeeIcon, "payments.view"),
      i("invoices", "/admin/invoices", ReceiptIcon, "invoices.view"),
      i("inventory", "/admin/inventory", PackageIcon, "inventory.view"),
    ]),
    g("communication", [
      i("whatsapp", "/admin/whatsapp", MessageCircleIcon, "whatsapp.view"),
      i("inbox", "/admin/inbox", MessagesSquareIcon, "whatsapp.view"),
      i("messageTemplates", "/admin/message-templates", FileTextIcon, "whatsapp.manage"),
      i("automation", "/admin/automation", BotIcon, "whatsapp.manage"),
    ]),
    g("insights", [i("reports", "/admin/reports", BarChart3Icon, "reports.view"), i("activityLogs", "/admin/activity-logs", HistoryIcon, "audit.view")]),
    g("system", [i("settings", "/admin/settings", SettingsIcon, "settings.manage"), i("users", "/admin/users", ShieldCheckIcon, "users.manage"), i("rolesPermissions", "/admin/roles-permissions", KeyRoundIcon, "users.manage")]),
  ],
  staff: [
    g("main", [i("dashboard", "/staff/dashboard", LayoutDashboardIcon), i("myJobs", "/staff/my-jobs", ClipboardListIcon)]),
    g("workflow", [
      i("diagnosis", "/staff/diagnosis", StethoscopeIcon),
      i("estimates", "/staff/estimates", FileTextIcon),
      i("repairUpdates", "/staff/repair-updates", WrenchIcon),
      i("testing", "/staff/testing", FlaskConicalIcon),
      i("parts", "/staff/parts", PackageIcon),
    ]),
    g("account", [i("attendance", "/staff/attendance", UserCheckIcon), i("profile", "/staff/profile", UserCircleIcon)]),
  ],
  dealer: [
    g("main", [i("dashboard", "/dealer/dashboard", LayoutDashboardIcon), i("submitLaptop", "/dealer/submit-laptop", SendIcon), i("submissions", "/dealer/submissions", LaptopIcon)]),
    g("finance", [i("charges", "/dealer/charges", ReceiptIcon), i("payments", "/dealer/payments", WalletIcon), i("settlements", "/dealer/settlements", ScaleIcon)]),
    g("account", [i("profile", "/dealer/profile", UserCircleIcon)]),
  ],
  customer: [
    g("main", [i("dashboard", "/customer/dashboard", HomeIcon), i("bookings", "/customer/bookings", CalendarCheck2Icon), i("services", "/customer/services", LaptopIcon)]),
    g("actions", [i("approvals", "/customer/approvals", ClipboardCheckIcon), i("payments", "/customer/payments", WalletIcon), i("invoices", "/customer/invoices", ReceiptIcon)]),
    g("account", [i("serviceHistory", "/customer/service-history", HistoryIcon), i("profile", "/customer/profile", UserCircleIcon)]),
  ],
};

export const PORTAL_FOR_ROLE: Record<UserRole, Portal> = { admin: "admin", staff: "staff", dealer: "dealer", customer: "customer" };

export function flattenNav(nav: NavGroup[]): NavItem[] {
  return nav.flatMap((x) => x.items);
}

/** Longest-prefix match so nested routes activate their parent item. */
export function findActiveNavItem(nav: NavGroup[], pathname: string): NavItem | undefined {
  let best: NavItem | undefined;
  for (const item of flattenNav(nav)) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.href.length) best = item;
    }
  }
  return best;
}

export const NOTIFICATION_ICON = BellRingIcon;
