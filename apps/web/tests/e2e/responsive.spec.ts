import { expect, isMobile, test } from "./fixtures";

const PAGES = [
  "/admin/dashboard",
  "/admin/bookings",
  "/admin/services",
  "/admin/customers",
  "/admin/staff",
  "/admin/dealers",
  "/admin/whatsapp",
  "/admin/whatsapp/configuration",
  "/admin/settings/business-profile",
  "/admin/settings/permissions",
];

test("no horizontal page overflow on any main screen", async ({ page, issues }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  expect(issues).toEqual([]);
});

test("mobile navigation drawer opens, navigates and closes", async ({ page }, info) => {
  test.skip(!isMobile(info.project.name), "mobile only");
  await page.goto("/admin/dashboard");
  await expect(page.getByTestId("app-sidebar")).toBeHidden();
  await page.getByTestId("mobile-nav-trigger").click();
  const drawer = page.getByTestId("mobile-navigation");
  await expect(drawer).toBeVisible();
  await drawer.getByRole("link", { name: "Dealers" }).click();
  await expect(page).toHaveURL(/\/admin\/dealers$/);
  await expect(drawer).toBeHidden();
  await page.getByTestId("mobile-nav-trigger").click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});
