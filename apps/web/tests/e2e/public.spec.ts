import { expect, test } from "@playwright/test";
import { latestOtp, uniquePhone } from "./helpers";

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

  test("tracking requires an OTP and does not reveal unknown services", async ({ page, request }) => {
    const phone = uniquePhone();
    await page.goto("/track");
    await page.locator("#track-code").fill("VAR-2026-999999");
    await page.locator("#track-phone").fill(phone);
    await page.getByRole("button", { name: "Send OTP" }).click();
    await page.locator("#track-otp").fill(await latestOtp(request, `+91${phone}`));
    await page.getByRole("button", { name: "Verify & view repair" }).click();
    await expect(page.getByTestId("track-error")).toContainText("No repair matches");
  });

  test("customers see no sign-in or registration, and the shop location is linked", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("banner").getByRole("link", { name: /sign in/i })).toHaveCount(0);
    await expect(page.getByTestId("visit-us")).toBeVisible();
    await expect(page.getByTestId("directions-button")).toHaveAttribute("href", /maps\.app\.goo\.gl|google\.com\/maps/);
    for (const brand of ["Dell", "HP", "Lenovo", "ASUS", "Acer", "MSI", "MacBook"]) await expect(page.getByText(brand, { exact: true }).first()).toBeVisible();
  });

  test("reviews page offers search and filters", async ({ page }) => {
    await page.goto("/reviews");
    await expect(page.getByTestId("reviews-explorer")).toBeVisible();
    await expect(page.getByTestId("reviews-search")).toBeVisible();
  });
});
