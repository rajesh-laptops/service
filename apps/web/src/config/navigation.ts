import {
  QrCodeIcon,
  ScanQrCodeIcon,
  TagIcon,
  BarChart3Icon,
  BellRingIcon,
  CalendarCheck2Icon,
  CalendarDaysIcon,
  ClipboardListIcon,
  FileTextIcon,
  FlaskConicalIcon,
  HistoryIcon,
  ClipboardCheckIcon,
  ImagesIcon,
  InstagramIcon,
  MegaphoneIcon,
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
  LayoutListIcon,
  MailPlusIcon,
  MailQuestionIcon,
  MessageCircleIcon,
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
  /** Alternatively: shown when the user holds any one of these (e.g. content authors or managers). */
  anyPermission?: Permission[];
  /** Related screens grouped under this item (shown nested in the sidebar). */
  children?: NavItem[];
}

export interface NavGroup {
  key: string;
  labelKey: TranslationKey;
  items: NavItem[];
}

/** Website content (staff authors draft, managers approve) — visible to either. */
const CONTENT_ROLES: Permission[] = ["content.create", "content.publish", "settings.manage"];
const c = (id: string, href: string, icon: LucideIcon, children?: NavItem[]): NavItem => ({ ...i(id, href, icon, undefined, children), anyPermission: CONTENT_ROLES });

const g = (key: string, items: NavItem[]): NavGroup => ({ key, labelKey: `nav.groups.${key}` as TranslationKey, items });
const i = (id: string, href: string, icon: LucideIcon, permission?: Permission, children?: NavItem[]): NavItem => ({
  id,
  href,
  icon,
  labelKey: `nav.items.${id}` as TranslationKey,
  permission,
  ...(children?.length ? { children } : {}),
});

export const NAVIGATION: Record<Portal, NavGroup[]> = {
  // Eight main admin areas; every other screen is grouped under the area it belongs to.
  admin: [
    g("main", [
      i("dashboard", "/admin/dashboard", LayoutDashboardIcon, "dashboard.view"),
      // WhatsApp Click-to-Chat: the four message templates the owner sends from each repair.
      i("whatsapp", "/admin/whatsapp", MessageCircleIcon, "whatsapp.view", [i("offers", "/admin/offers", TagIcon, "settings.manage")]),
      i("allRepairs", "/admin/services", ClipboardListIcon, "services.viewAll", [
        i("estimates", "/admin/estimates", FileTextIcon, "services.viewAll"),
        i("repairTracking", "/admin/tracking", SearchCheckIcon, "services.viewAll"),
        i("serviceHistory", "/admin/service-history", HistoryIcon, "services.viewAll"),
        i("inventory", "/admin/inventory", PackageIcon, "inventory.view"),
      ]),
      i("bookings", "/admin/bookings", CalendarCheck2Icon, "bookings.view", [
        i("calendar", "/admin/calendar", CalendarDaysIcon, "bookings.view"),
        i("enquiries", "/admin/enquiries", MailQuestionIcon, "customers.view"),
      ]),
      i("customers", "/admin/customers", UsersIcon, "customers.view", [
        i("reviews", "/admin/reviews", StarIcon, "settings.manage"),
        i("dealers", "/admin/dealers", StoreIcon, "dealers.view"),
        i("dealerOrders", "/admin/dealer-orders", ShoppingCartIcon, "dealers.view"),
        i("laptopListings", "/admin/laptops", LaptopIcon, "dealers.view"),
        i("laptopApprovals", "/admin/laptops/pending", BadgeCheckIcon, "dealers.manage"),
        i("laptopEnquiries", "/admin/laptop-enquiries", InboxIcon, "dealers.view"),
      ]),
      i("staff", "/admin/staff", UserCogIcon, "staff.view", [
        i("users", "/admin/users", ShieldCheckIcon, "users.manage"),
        i("invitations", "/admin/invitations", MailPlusIcon, "users.manage"),
        i("rolesPermissions", "/admin/roles-permissions", KeyRoundIcon, "users.manage"),
        i("staffMoney", "/admin/staff-money", HandCoinsIcon, "payments.view"),
        i("activityLogs", "/admin/activity-logs", HistoryIcon, "audit.view"),
      ]),
      i("attendance", "/admin/attendance", UserCheckIcon, "attendance.manage"),
      i("reports", "/admin/reports", BarChart3Icon, "reports.view", [
        i("analytics", "/admin/analytics", TrendingUpIcon, "reports.view"),
        i("payments", "/admin/payments", IndianRupeeIcon, "payments.view"),
        i("invoices", "/admin/invoices", ReceiptIcon, "invoices.view"),
        i("expenses", "/admin/expenses", WalletIcon, "payments.view"),
      ]),
      i("settings", "/admin/settings", SettingsIcon, "settings.manage", [
        i("catalog", "/admin/catalog", LayersIcon, "settings.manage"),
        i("refurbished", "/admin/refurbished", LaptopIcon, "inventory.view"),
        i("mediaGallery", "/admin/media", ImagesIcon, "settings.manage"),
        i("blog", "/admin/blog", NewspaperIcon, "settings.manage"),
        i("websitePosts", "/admin/posts", MegaphoneIcon, "settings.manage"),
        i("contentReview", "/admin/content-review", ClipboardCheckIcon, "settings.manage"),
        i("digitalProfile", "/admin/digital-profile", QrCodeIcon, "settings.manage"),
        i("qrStudio", "/admin/qr-studio", ScanQrCodeIcon, "settings.manage"),
      ]),
    ]),
  ],
  // Staff start working immediately: Repair a Laptop first, workflow queues grouped under it.
  staff: [
    g("main", [
      i("home", "/staff/dashboard", LayoutDashboardIcon),
      i("repairLaptop", "/staff/repair", WrenchIcon, undefined, [
        i("diagnosis", "/staff/diagnosis", StethoscopeIcon),
        i("estimates", "/staff/estimates", FileTextIcon),
        i("repairUpdates", "/staff/repair-updates", WrenchIcon),
        i("testing", "/staff/testing", FlaskConicalIcon),
        i("parts", "/staff/parts", PackageIcon),
      ]),
      i("allRepairs", "/staff/all-repairs", LayoutListIcon),
      i("customers", "/staff/customers", UsersIcon),
      i("myHistory", "/staff/history", HistoryIcon),
      i("payments", "/staff/payments", IndianRupeeIcon, "payments.create"),
      i("invoices", "/staff/invoices", ReceiptIcon, "invoices.create"),
      i("attendance", "/staff/attendance", UserCheckIcon),
      c("websiteContent", "/staff/content", ClipboardCheckIcon, [
        c("refurbished", "/staff/refurbished", LaptopIcon),
        c("blog", "/staff/blog", NewspaperIcon),
        c("websitePosts", "/staff/posts", MegaphoneIcon),
        c("gallery", "/staff/gallery", ImagesIcon),
        c("instagramPosts", "/staff/instagram", InstagramIcon),
      ]),
      i("profile", "/staff/profile", UserCircleIcon, undefined, [i("staffMoney", "/staff/money", HandCoinsIcon)]),
    ]),
  ],
  dealer: [
    g("main", [
      i("dashboard", "/dealer/dashboard", LayoutDashboardIcon, undefined, [
        i("myLaptops", "/dealer/laptops", LaptopIcon),
        i("addLaptop", "/dealer/laptops/new", PlusCircleIcon),
        i("salesEnquiries", "/dealer/enquiries", InboxIcon),
        i("laptopCategories", "/dealer/laptops/categories", FolderTreeIcon),
      ]),
      i("orders", "/dealer/orders", ShoppingCartIcon, undefined, [
        i("catalogue", "/dealer/catalogue", ShoppingBagIcon),
        i("dealerInventory", "/dealer/inventory", PackageIcon),
        i("invoices", "/dealer/invoices", FileTextIcon),
        i("charges", "/dealer/charges", ReceiptIcon),
        i("payments", "/dealer/payments", WalletIcon),
        i("settlements", "/dealer/settlements", ScaleIcon),
      ]),
      i("serviceRequests", "/dealer/submit-laptop", SendIcon),
      i("repairHistory", "/dealer/submissions", WrenchIcon),
      i("profile", "/dealer/profile", UserCircleIcon),
    ]),
  ],
};

/** Customers have no portal — they track repairs directly using their unique Repair ID. */
export const PORTAL_FOR_ROLE: Partial<Record<UserRole, Portal>> = { admin: "admin", staff: "staff", dealer: "dealer" };

/** Every item including nested children (used for route access, active state and search). */
export function flattenItems(items: NavItem[]): NavItem[] {
  return items.flatMap((x) => [x, ...flattenItems(x.children ?? [])]);
}

export function flattenNav(nav: NavGroup[]): NavItem[] {
  return nav.flatMap((x) => flattenItems(x.items));
}

/** Keep only items the user may open; a parent stays when it or any child is permitted. */
export function filterNavForPermissions(nav: NavGroup[], permissions?: readonly string[] | null): NavGroup[] {
  const allowed = (item: NavItem) =>
    !permissions ||
    (item.anyPermission ? item.anyPermission.some((p) => permissions.includes(p)) : !item.permission || permissions.includes(item.permission));
  const filterItem = (item: NavItem): NavItem | null => {
    const children = (item.children ?? []).map(filterItem).filter((c): c is NavItem => !!c);
    if (allowed(item)) return { ...item, children };
    if (!children.length) return null;
    // Parent itself not permitted: open its first permitted child instead.
    return { ...item, href: children[0]!.href, permission: children[0]!.permission, children };
  };
  return nav.map((group) => ({ ...group, items: group.items.map(filterItem).filter((x): x is NavItem => !!x) })).filter((group) => group.items.length > 0);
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
  if (clean === "/admin/invoices/new") return { permission: "invoices.create" };
  if (clean === "/admin/services/new") return { permission: "services.create" };
  const item = findActiveNavItem(NAVIGATION.admin, clean);
  if (!item?.permission) return null;
  return { permission: item.permission };
}

export const NOTIFICATION_ICON = BellRingIcon;
