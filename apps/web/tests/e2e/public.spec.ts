import { expect, test } from "@playwright/test";
import { uniquePhone } from "./helpers";

test.describe("public website", () => {
  test("landing page leads to booking", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your laptop, repaired");
    await page.getByTestId("hero-book").click();
    await expect(page).toHaveURL(/\/book-repair$/);
    await expect(page.getByTestId("slot-picker")).toBeVisible();
  });

  test("services and legal pages render", async ({ page }) => {
    await page.goto("/services");
    await expect(page.getByRole("heading", { name: "Data recovery" })).toBeVisible();
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy policy");
    await page.goto("/terms");
    await expect(page.getByRole("heading", { name: "Warranty" })).toBeVisible();
  });

  test("switches language to Telugu", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("language-switcher").click();
    await page.getByTestId("locale-te").click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("మీ ల్యాప్‌టాప్");
  });

  test("books a slot end to end", async ({ page }) => {
    await page.goto("/book-repair");
    const days = page.getByTestId("slot-picker").locator("button[aria-pressed]");
    // Pick the first open day that has a free slot.
    let picked = false;
    for (let i = 1; i < 8 && !picked; i++) {
      await days.nth(i).click();
      await expect(page.getByText("Checking availability")).toHaveCount(0);
      const slot = page.locator('button[data-testid^="slot-"]:not([disabled])').first();
      if (await slot.count()) {
        await slot.click();
        picked = true;
      }
    }
    expect(picked).toBe(true);
    const form = page.getByTestId("booking-form");
    await form.getByLabel(/Full name/).fill("E2E Customer");
    await form.getByLabel(/Mobile number/).fill(uniquePhone());
    await form.getByLabel(/Brand/).click();
    await page.getByRole("option", { name: "Dell" }).click();
    await form.getByLabel(/Model/).fill("Inspiron 15 3520");
    await form.getByRole("combobox", { name: /^Problem/ }).click();
    await page.getByRole("option", { name: "Screen & display" }).click();
    await form.getByLabel(/Problem description/).fill("The display flickers and goes black after a few minutes.");
    await form.getByLabel(/terms of service/).check();
    await form.getByRole("button", { name: "Confirm booking" }).click();
    await expect(page.getByTestId("booking-success")).toBeVisible();
    await expect(page.getByTestId("booking-success")).toContainText(/BK-\d{4}-\d{6}/);
  });

  test("tracking does not reveal unknown services", async ({ page }) => {
    await page.goto("/track");
    await page.locator("#track-code").fill("VAR-2026-999999");
    await page.locator("#track-phone").fill("9876543210");
    await page.getByRole("button", { name: "Track", exact: true }).click();
    await expect(page.getByText("No repair matches this Service ID")).toBeVisible();
  });
});
