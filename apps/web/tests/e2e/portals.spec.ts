import { expect, test } from "@playwright/test";
import { ADMIN, createBookingViaApi, latestOtp, signIn, signInAsAdmin, uniquePhone } from "./helpers";

test.describe("secure portals", () => {
  test("portals require sign-in", async ({ page }) => {
    await page.goto("/admin/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fdashboard/);
    // There is no customer portal at all.
    const res = await page.goto("/customer/dashboard");
    expect(res?.status()).toBe(404);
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

    // Customers have no account: they verify the registered mobile with an OTP on /track.
    const code = (await page.getByText(/VAR-\d{4}-\d{6}/).first().textContent())!.match(/VAR-\d{4}-\d{6}/)![0];
    const ctx = await browser.newContext();
    const customer = await ctx.newPage();
    await customer.goto(`/track?id=${code}`);
    await customer.locator("#track-phone").fill(phone);
    await customer.getByRole("button", { name: "Send OTP" }).click();
    await customer.locator("#track-otp").fill(await latestOtp(request, `+91${phone}`));
    await customer.getByRole("button", { name: "Verify & view repair" }).click();
    await expect(customer.getByTestId("track-result")).toContainText("ThinkPad E14");
    await expect(customer.getByTestId("track-result")).toContainText(code);
    await customer.getByTestId("track-done").click();
    await expect(customer.getByTestId("track-form")).toBeVisible();
    await ctx.close();
  });
});

test.describe("authentication screens", () => {
  test("login validates input, toggles password visibility and rejects wrong credentials", async ({ page }) => {
    await page.goto("/login");
    await page.getByTestId("login-submit").click();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();
    await page.locator("#email").fill(ADMIN.email);
    await page.locator("#password").fill("wrong-password-1");
    await expect(page.locator("#password")).toHaveAttribute("type", "password");
    await page.getByTestId("password-toggle").click();
    await expect(page.locator("#password")).toHaveAttribute("type", "text");
    await page.getByTestId("login-submit").click();
    await expect(page.getByTestId("login-error")).toContainText("Incorrect email or password");
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.getByText("Send OTP")).toHaveCount(0);
  });

  test("forgot password sends a reset email without revealing accounts", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password/);
    await page.locator("#reset-email").fill("not-an-email");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();
    await page.locator("#reset-email").fill("nobody@local.test");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByTestId("reset-sent")).toContainText("nobody@local.test");
  });

  test("admin registers a staff member who then lands on the staff dashboard", async ({ page, browser }) => {
    const email = `staff${Date.now()}@local.test`;
    await signInAsAdmin(page);
    await page.goto("/admin/staff");
    await page.getByTestId("register-staff-link").click();
    const form = page.getByTestId("register-staff-form");
    await form.getByLabel(/^Name/).fill("E2E Technician");
    await form.getByLabel(/^Email/).fill(email);
    await form.getByLabel(/^Password/).fill("Tech-pass-2026");
    await form.getByLabel(/^Confirm password/).fill("Tech-pass-2026");
    await form.getByRole("button", { name: "Register staff" }).click();
    await expect(page.getByTestId("staff-registered")).toContainText(email);

    const ctx = await browser.newContext();
    const staff = await ctx.newPage();
    await signIn(staff, email, "Tech-pass-2026");
    await staff.waitForURL("**/staff/dashboard");
    // Staff cannot open the admin-only registration page.
    await staff.goto("/admin/staff/register");
    await expect(staff).not.toHaveURL(/\/admin\/staff\/register/);
    await ctx.close();
  });
});
