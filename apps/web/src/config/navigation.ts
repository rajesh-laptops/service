import {
  ActivityIcon,
  BarChart3Icon,
  BellRingIcon,
  BotIcon,
  CalendarCheck2Icon,
  CalendarDaysIcon,
  ClipboardListIcon,
  FileTextIcon,
  FlaskConicalIcon,
  HistoryIcon,
  ImagesIcon,
  IndianRupeeIcon,
  KeyRoundIcon,
  LaptopIcon,
  HandCoinsIcon,
  NewspaperIcon,
  BadgeCheckIcon,
  FolderTreeIcon,
  InboxIcon,
  PlusCircleIcon,
  LayersIcon,
  LayoutDashboardIcon,
  MailPlusIcon,
  MailQuestionIcon,
  MessageCircleIcon,
  MessagesSquareIcon,
  PackageIcon,
  ReceiptIcon,
  ScaleIcon,
  SearchCheckIcon,
  SendIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  StarIcon,
  StethoscopeIcon,
  StoreIcon,
  TrendingUpIcon,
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

export type Portal = "admin" | "staff" | "dealer";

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
const i = (id: string, href: string, icon: LucideIcon, permission?: Permission): NavItem => ({
  id,
  href,
  icon,
  labelKey: `nav.items.${id}` as TranslationKey,
  permission,
});

/**
 * WhatsApp screens are hidden from navigation until the WhatsApp integration is switched on
 * (set NEXT_PUBLIC_WHATSAPP_ENABLED=true in Vercel). The pages and server code are unchanged.
 */
export const WHATSAPP_ENABLED = process.env.NEXT_PUBLIC_WHATSAPP_ENABLED === "true";

export const NAVIGATION: Record<Portal, NavGroup[]> = {
  admin: [
    g("overview", [
      i("dashboard", "/admin/dashboard", LayoutDashboardIcon, "dashboard.view"),
      i("analytics", "/admin/analytics", TrendingUpIcon, "reports.view"),
      i("reports", "/admin/reports", BarChart3Icon, "reports.view"),
    ]),
    g("customersGroup", [
      i("customers", "/admin/customers", UsersIcon, "customers.view"),
      i("enquiries", "/admin/enquiries", MailQuestionIcon, "customers.view"),
      i("bookings", "/admin/bookings", CalendarCheck2Icon, "bookings.view"),
      i("repairTracking", "/admin/tracking", SearchCheckIcon, "services.viewAll"),
      i("reviews", "/admin/reviews", StarIcon, "settings.manage"),
    ]),
    g("repairs", [
      i("services", "/admin/services", ClipboardListIcon, "services.viewAll"),
      i("serviceHistory", "/admin/service-history", HistoryIcon, "services.viewAll"),
      i("estimates", "/admin/estimates", FileTextIcon, "services.viewAll"),
      i("calendar", "/admin/calendar", CalendarDaysIcon, "bookings.view"),
    ]),
    g("business", [
      i("catalog", "/admin/catalog", LayersIcon, "settings.manage"),
      i("refurbished", "/admin/refurbished", LaptopIcon, "inventory.view"),
      i("inventory", "/admin/inventory", PackageIcon, "inventory.view"),
      i("dealers", "/admin/dealers", StoreIcon, "dealers.view"),
      i("dealerOrders", "/admin/dealer-orders", ShoppingCartIcon, "dealers.view"),
    ]),
    g("sales", [
      i("laptopListings", "/admin/laptops", LaptopIcon, "dealers.view"),
      i("laptopApprovals", "/admin/laptops/pending", BadgeCheckIcon, "dealers.manage"),
      i("laptopEnquiries", "/admin/laptop-enquiries", InboxIcon, "dealers.view"),
    ]),
    g("finance", [
      i("payments", "/admin/payments", IndianRupeeIcon, "payments.view"),
      i("staffMoney", "/admin/staff-money", HandCoinsIcon, "payments.view"),
      i("invoices", "/admin/invoices", ReceiptIcon, "invoices.view"),
      i("expenses", "/admin/expenses", WalletIcon, "payments.view"),
    ]),
    g("team", [
      i("users", "/admin/users", ShieldCheckIcon, "users.manage"),
      i("invitations", "/admin/invitations", MailPlusIcon, "users.manage"),
      i("staff", "/admin/staff", UserCogIcon, "staff.view"),
      i("attendance", "/admin/attendance", UserCheckIcon, "attendance.manage"),
      i("rolesPermissions", "/admin/roles-permissions", KeyRoundIcon, "users.manage"),
      i("activityLogs", "/admin/activity-logs", HistoryIcon, "audit.view"),
    ]),
    ...(WHATSAPP_ENABLED
      ? [
          g("communication", [
            i("whatsapp", "/admin/whatsapp", MessageCircleIcon, "whatsapp.view"),
            i("inbox", "/admin/inbox", MessagesSquareIcon, "whatsapp.view"),
            i("messageTemplates", "/admin/message-templates", FileTextIcon, "whatsapp.manage"),
            i("automation", "/admin/automation", BotIcon, "whatsapp.manage"),
          ]),
        ]
      : []),
    g("website", [
      i("mediaGallery", "/admin/media", ImagesIcon, "settings.manage"),
      i("blog", "/admin/blog", NewspaperIcon, "settings.manage"),
    ]),
    g("system", [
      i("settings", "/admin/settings", SettingsIcon, "settings.manage"),
      i("integrationStatus", "/admin/system", ActivityIcon, "settings.manage"),
    ]),
  ],
  staff: [
    g("main", [
      i("dashboard", "/staff/dashboard", LayoutDashboardIcon),
      i("myJobs", "/staff/my-jobs", ClipboardListIcon),
    ]),
    g("workflow", [
      i("diagnosis", "/staff/diagnosis", StethoscopeIcon),
      i("estimates", "/staff/estimates", FileTextIcon),
      i("repairUpdates", "/staff/repair-updates", WrenchIcon),
      i("testing", "/staff/testing", FlaskConicalIcon),
      i("parts", "/staff/parts", PackageIcon),
      i("serviceHistory", "/staff/history", HistoryIcon),
    ]),
    g("account", [
      i("staffMoney", "/staff/money", HandCoinsIcon),
      i("attendance", "/staff/attendance", UserCheckIcon),
      i("profile", "/staff/profile", UserCircleIcon),
    ]),
  ],
  dealer: [
    g("main", [
      i("dashboard", "/dealer/dashboard", LayoutDashboardIcon),
    ]),
    g("sales", [
      i("myLaptops", "/dealer/laptops", LaptopIcon),
      i("addLaptop", "/dealer/laptops/new", PlusCircleIcon),
      i("salesEnquiries", "/dealer/enquiries", InboxIcon),
      i("laptopCategories", "/dealer/laptops/categories", FolderTreeIcon),
    ]),
    g("operations", [
      i("submitLaptop", "/dealer/submit-laptop", SendIcon),
      i("submissions", "/dealer/submissions", WrenchIcon),
    ]),
    g("business", [
      i("catalogue", "/dealer/catalogue", ShoppingBagIcon),
      i("dealerInventory", "/dealer/inventory", PackageIcon),
      i("orders", "/dealer/orders", ShoppingCartIcon),
    ]),
    g("finance", [
      i("invoices", "/dealer/invoices", FileTextIcon),
      i("charges", "/dealer/charges", ReceiptIcon),
      i("payments", "/dealer/payments", WalletIcon),
      i("settlements", "/dealer/settlements", ScaleIcon),
    ]),
    g("account", [i("profile", "/dealer/profile", UserCircleIcon)]),
  ],
};

/** Customers have no portal — they track repairs directly using their unique Repair ID. */
export const PORTAL_FOR_ROLE: Partial<Record<UserRole, Portal>> = { admin: "admin", staff: "staff", dealer: "dealer" };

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

/**
 * Server-side authorization rule for restricted `/admin/*` routes.
 * Admins pass all routes; staff must hold the returned permission (or are denied for `adminOnly` routes).
 */
export function adminRouteAccess(pathname: string): { adminOnly?: boolean; permission?: Permission } | null {
  const clean = pathname.split("?")[0] ?? "";
  if (
    clean === "/admin/staff/register" ||
    clean.startsWith("/admin/staff/register/") ||
    clean === "/admin/invitations" ||
    clean.startsWith("/admin/invitations/")
  ) {
    return { adminOnly: true };
  }
  const item = findActiveNavItem(NAVIGATION.admin, clean);
  if (!item?.permission) return null;
  return { permission: item.permission };
}

export const NOTIFICATION_ICON = BellRingIcon;
