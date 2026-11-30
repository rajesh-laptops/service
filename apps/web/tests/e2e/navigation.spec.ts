import { ALL_NAV_ITEMS } from "../../src/config/navigation";
import { expect, isMobile, test } from "./fixtures";
import en from "../../src/lib/i18n/locales/en/common.json" with { type: "json" };

const label = (key: string) =>
  key.split(".").reduce<unknown>((n, k) => (n as Record<string, unknown>)[k], en) as string;

test.describe("navigation", () => {
  test("root redirects to the admin dashboard", async ({ page, issues }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
    await expect(page.getByTestId("dashboard-greeting")).toContainText(
      /Good (morning|afternoon|evening), Admin/,
    );
    expect(issues).toEqual([]);
  });

  test("every sidebar link navigates to a working page", async ({ page, issues }, info) => {
    test.skip(isMobile(info.project.name), "desktop sidebar");
    await page.goto("/admin/dashboard");
    const sidebar = page
      .getByTestId("app-sidebar")
      .getByRole("navigation", { name: "Main navigation" });
    for (const item of ALL_NAV_ITEMS) {
      await sidebar.locator(`a[href="${item.href}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${item.href}$`));
      await expect(page.getByTestId("topbar-title")).toHaveText(label(item.labelKey));
      await expect(sidebar.locator(`a[href="${item.href}"]`)).toHaveAttribute(
        "aria-current",
        "page",
      );
      if (item.phase) await expect(page.getByTestId("coming-soon")).toBeVisible();
    }
    expect(issues).toEqual([]);
  });

  test("breadcrumbs link back to parent pages", async ({ page }, info) => {
    test.skip(isMobile(info.project.name), "breadcrumbs hidden on phones");
    await page.goto("/admin/whatsapp/webhooks");
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs).toContainText("Webhook Monitoring");
    await crumbs.getByRole("link", { name: "WhatsApp Center" }).click();
    await expect(page).toHaveURL(/\/admin\/whatsapp$/);
  });

  test("unknown routes render the not-found state", async ({ page }) => {
    const res = await page.goto("/admin/whatsapp/not-a-section");
    expect(res?.status()).toBe(404);
    await expect(page.getByText("Page not found")).toBeVisible();
  });

  test("global search navigates with the keyboard", async ({ page }, info) => {
    test.skip(isMobile(info.project.name), "keyboard shortcut");
    await page.goto("/admin/dashboard");
    await page.keyboard.press("Control+k");
    await page.getByTestId("global-search-input").fill("integr");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/admin\/settings\/integrations$/);
  });
});
