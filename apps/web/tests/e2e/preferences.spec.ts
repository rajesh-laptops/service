import { expect, isMobile, test } from "./fixtures";

test("theme preference persists across reloads without a flash", async ({ page, issues }) => {
  await page.goto("/admin/dashboard");
  await page.getByTestId("theme-switcher").click();
  await page.getByTestId("theme-dark").click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await page.evaluate(() => localStorage.getItem("lsc-theme"))).toBe("dark");
  await page.getByTestId("theme-switcher").click();
  await page.getByTestId("theme-light").click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  expect(issues).toEqual([]);
});

test("language switch translates the UI and persists (server-rendered)", async ({
  page,
  issues,
}) => {
  await page.goto("/admin/dashboard");
  await page.getByTestId("language-switcher").click();
  await page.getByTestId("locale-te").click();
  await expect(page.getByTestId("topbar-title")).toHaveText("డ్యాష్‌బోర్డ్");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(page.getByTestId("topbar-title")).toHaveText("డ్యాష్‌బోర్డ్");
  await page.getByTestId("language-switcher").click();
  await page.getByTestId("locale-hi").click();
  await expect(page.getByTestId("topbar-title")).toHaveText("डैशबोर्ड");
  expect(issues).toEqual([]);
});

test("sidebar collapse persists and keeps tooltips", async ({ page }, info) => {
  test.skip(isMobile(info.project.name), "desktop sidebar");
  await page.goto("/admin/services");
  const sidebar = page.getByTestId("app-sidebar");
  await page.getByTestId("sidebar-collapse").click();
  await expect(sidebar).toHaveAttribute("data-collapsed", "true");
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBe(76);
  await sidebar.getByRole("link", { name: "Bookings" }).hover();
  await expect(page.getByRole("tooltip")).toHaveText("Bookings");
  await page.reload();
  await expect(sidebar).toHaveAttribute("data-collapsed", "true");
  await page.getByTestId("sidebar-collapse").click();
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBe(250);
});
