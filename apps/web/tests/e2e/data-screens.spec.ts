import { enableDemo, expect, isMobile, test } from "./fixtures";

test("live data shows honest zero-data states", async ({ page, issues }) => {
  await page.goto("/admin/dashboard");
  for (const id of [
    "stat-todays-bookings",
    "stat-active-jobs",
    "stat-waiting-approval",
    "stat-ready",
  ]) {
    await expect(page.getByTestId(id)).toContainText("0");
    await expect(page.getByTestId(id)).toContainText("No records yet");
  }
  await expect(page.getByTestId("whatsapp-connection-status")).toHaveAttribute(
    "data-state",
    "not_configured",
  );
  await page.goto("/admin/services");
  await expect(page.getByText("No service jobs yet")).toBeVisible();
  expect(issues).toEqual([]);
});

test("service table: demo preview, search, status filter, sorting, pagination, details", async ({
  page,
  issues,
}, info) => {
  test.skip(isMobile(info.project.name), "desktop table interactions");
  await page.goto("/admin/services");
  await enableDemo(page);
  const rows = page.getByTestId("data-row");
  await expect(rows).toHaveCount(10);
  await expect(page.getByTestId("pagination-range")).toContainText("of 38");

  await page.getByTestId("pagination-next").click();
  await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 4");

  await page.getByRole("button", { name: "Sort by Service ID" }).click();
  await expect(page.getByRole("columnheader", { name: /Service ID/ })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  await expect(rows.first()).toContainText("SRV-2026-000410");

  await page.getByTestId("services-status-filter").click();
  await page.getByRole("menuitemcheckbox", { name: "Delivered" }).click();
  await page.keyboard.press("Escape");
  const count = await rows.count();
  for (let i = 0; i < count; i++) await expect(rows.nth(i)).toContainText("Delivered");

  await page.getByTestId("clear-filters").click();
  await page.getByTestId("services-search").fill("SRV-2026-000415");
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await expect(page.getByTestId("service-details")).toContainText("SRV-2026-000415");
  await page.keyboard.press("Escape");

  await page.getByTestId("column-visibility").click();
  await page.getByRole("menuitemcheckbox", { name: "Problem" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("columnheader", { name: "Problem" })).toHaveCount(0);
  expect(issues).toEqual([]);
});

test("bookings: calendar/list views and details drawer", async ({ page }, info) => {
  test.skip(isMobile(info.project.name), "desktop");
  await page.goto("/admin/bookings");
  await enableDemo(page);
  await page.getByTestId("view-calendar").click();
  await expect(page.getByTestId("booking-calendar")).toBeVisible();
  await page.getByTestId("view-list").click();
  await page.getByTestId("data-row").first().click();
  await expect(page.getByTestId("booking-details")).toBeVisible();
});

test("customers: filters and profile page", async ({ page }, info) => {
  test.skip(isMobile(info.project.name), "desktop");
  await page.goto("/admin/customers");
  await enableDemo(page);
  await page.getByTestId("customers-name-filter").fill("zzzz");
  await expect(page.getByText("No results match your filters.")).toBeVisible();
  await page.getByTestId("customers-name-filter").fill("");
  await page.getByTestId("data-row").first().click();
  await expect(page).toHaveURL(/\/admin\/customers\/demo-cus-/);
  await expect(page.getByTestId("customer-name")).toBeVisible();
  await expect(page.getByRole("button", { name: /Message on WhatsApp/ })).toBeDisabled();
});

test("demo preview never calls data APIs or writes anywhere", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") writes.push(`${r.method()} ${r.url()}`);
  });
  await page.goto("/admin/staff");
  await enableDemo(page);
  await expect(page.getByTestId("staff-card").first()).toBeVisible();
  await page.getByTestId("staff-card").first().getByRole("button").click();
  await expect(page.getByTestId("staff-details")).toBeVisible();
  expect(writes).toEqual([]);
});
