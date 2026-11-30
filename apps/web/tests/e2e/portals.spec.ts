import { expect, test } from "@playwright/test";
import { createBookingViaApi, latestOtp, signInAsAdmin, uniquePhone } from "./helpers";

test.describe("secure portals", () => {
  test("portals require sign-in", async ({ page }) => {
    await page.goto("/admin/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fdashboard/);
    await page.goto("/customer/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("admin confirms a booking, receives the laptop and the customer sees it", async ({ page, request, browser }) => {
    const phone = uniquePhone();
    const name = `E2E ${phone}`;
    const booking = await createBookingViaApi(request, phone, name);

    await signInAsAdmin(page);
    await expect(page.getByTestId("dashboard-greeting")).toBeVisible();

    await page.goto("/admin/bookings");
    await page.getByTestId("bookings-table").getByText(booking.code).click();
    const drawer = page.getByTestId("booking-drawer");
    await drawer.getByTestId("booking-confirm").click();
    await expect(page.getByText("Booking confirmed")).toBeVisible();
    await drawer.getByTestId("booking-convert").click();
    await page.getByRole("dialog").last().getByRole("button", { name: "Receive laptop" }).click();
    await expect(page.getByText(/Service VAR-\d{4}-\d{6} created/)).toBeVisible();

    // Customer signs in with phone OTP (Auth emulator) and sees the repair.
    const ctx = await browser.newContext();
    const customer = await ctx.newPage();
    await customer.goto("/login");
    await customer.locator("#phone").fill(phone);
    await customer.getByRole("button", { name: "Send OTP" }).click();
    await customer.locator("#otp").fill(await latestOtp(request, `+91${phone}`));
    await customer.getByRole("button", { name: "Verify & sign in" }).click();
    await customer.waitForURL("**/customer/dashboard");
    await customer.goto("/customer/services");
    await expect(customer.getByTestId("customer-services")).toContainText("ThinkPad E14");
    await ctx.close();
  });
});
