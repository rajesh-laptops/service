import { buildBreadcrumbs } from "@/config/breadcrumbs";
import { ADMIN_NAVIGATION, ALL_NAV_ITEMS, findActiveNavItem } from "@/config/navigation";

describe("navigation config", () => {
  it("has the six required groups in order", () => {
    expect(ADMIN_NAVIGATION.map((g) => g.key)).toEqual([
      "main",
      "operations",
      "business",
      "communication",
      "insights",
      "system",
    ]);
  });
  it("has unique ids and hrefs", () => {
    expect(new Set(ALL_NAV_ITEMS.map((i) => i.id)).size).toBe(ALL_NAV_ITEMS.length);
    expect(new Set(ALL_NAV_ITEMS.map((i) => i.href)).size).toBe(ALL_NAV_ITEMS.length);
  });
  it("uses longest-prefix matching for active items", () => {
    expect(findActiveNavItem("/admin/whatsapp/inbox")?.id).toBe("whatsappInbox");
    expect(findActiveNavItem("/admin/whatsapp/configuration")?.id).toBe("whatsapp");
    expect(findActiveNavItem("/admin/customers/abc")?.id).toBe("customers");
    expect(findActiveNavItem("/admin/settings/theme")?.id).toBe("settings");
    expect(findActiveNavItem("/elsewhere")).toBeUndefined();
  });
  it("builds breadcrumbs with section labels", () => {
    expect(buildBreadcrumbs("/admin/settings/theme").map((c) => c.labelKey)).toEqual([
      "nav.admin",
      "nav.items.settings",
      "settings.sections.theme",
    ]);
    expect(buildBreadcrumbs("/admin/whatsapp/webhooks").map((c) => c.labelKey)).toEqual([
      "nav.admin",
      "nav.items.whatsapp",
      "whatsapp.sections.webhooks",
    ]);
    expect(buildBreadcrumbs("/admin/dashboard")).toHaveLength(2);
  });
});
