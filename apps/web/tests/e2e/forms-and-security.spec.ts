import { expect, test } from "./fixtures";

test("add customer: validation, then an honest 'not saved' result", async ({ page, issues }) => {
  await page.goto("/admin/dashboard");
  await page.getByRole("link", { name: /Add Customer/ }).click();
  await expect(page).toHaveURL(/\/admin\/customers\?action=create/);
  const sheet = page.getByTestId("add-customer-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByTestId("form-submit").click();
  await expect(sheet.getByText("This field is required.").first()).toBeVisible();

  await sheet.getByLabel(/^Name/).fill("Ravi Kumar");
  await sheet.getByLabel(/Mobile/).fill("9876543210");
  const response = page.waitForResponse("**/api/customers");
  await sheet.getByTestId("form-submit").click();
  expect((await response).status()).toBe(401);
  await expect(page.getByText("Not saved").first()).toBeVisible();
  await expect(page.getByText("Saved successfully")).toHaveCount(0);
  expect(issues).toEqual([]);
});

test("WhatsApp configuration validates IDs and never accepts a token", async ({
  page,
  request,
}) => {
  await page.goto("/admin/whatsapp/configuration");
  const form = page.getByTestId("whatsapp-config-form");
  await form.getByLabel(/Phone Number ID/).fill("abc");
  await page.getByTestId("whatsapp-config-submit").click();
  await expect(form.getByText(/numeric ID from Meta/).first()).toBeVisible();
  await expect(form.locator("input[type=password], input[name*=token i]")).toHaveCount(0);

  const status = await request.get("/api/whatsapp/status");
  const body = await status.json();
  expect(body.ok).toBe(true);
  expect(body.data.state).not.toBe("connected");
  expect(JSON.stringify(body)).not.toMatch(/accessToken"\s*:\s*"/);
});

test("privileged APIs reject unauthenticated writes", async ({ request }) => {
  for (const [method, path] of [
    ["PUT", "/api/whatsapp/config"],
    ["PUT", "/api/settings/business-profile"],
    ["POST", "/api/staff"],
    ["POST", "/api/customers"],
    ["POST", "/api/dealers"],
  ] as const) {
    const res = await request.fetch(path, { method, data: {} });
    expect(res.status(), path).toBe(401);
    expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
  }
});

test("security headers are set", async ({ request }) => {
  const res = await request.get("/admin/dashboard");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["x-powered-by"]).toBeUndefined();
});

test("settings language section switches language", async ({ page }) => {
  await page.goto("/admin/settings/language");
  await page.getByTestId("settings-locale-hi").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("सेटिंग्स");
  await page.getByTestId("settings-locale-en").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
});
