import type { APIRequestContext, Page } from "@playwright/test";

export const ADMIN = { email: "e2e-admin@local.test", password: "E2eAdmin2026" };
const AUTH_EMULATOR = "http://127.0.0.1:9099";
const PROJECT = "demo-lsc";

/** A unique valid Indian mobile number per test run (avoids duplicate-booking guards). */
export function uniquePhone(): string {
  return `9${String(Date.now()).slice(-9)}`;
}

/** Next open booking day (skips Sundays, the default closed day). */
export function nextWorkingDate(offset = 1): string {
  const d = new Date(Date.now() + offset * 86_400_000);
  while (new Date(d.toLocaleString("en-US", { timeZone: "Asia/Kolkata" })).getDay() === 0) d.setTime(d.getTime() + 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}

export async function createBookingViaApi(request: APIRequestContext, phone: string, name: string) {
  const res = await request.post("/api/commands/createBooking", {
    data: {
      name, phone, email: `e2e${phone}@gmail.com`, brand: "Lenovo", model: "ThinkPad E14", problemCategory: "battery",
      description: "Battery drains within thirty minutes of unplugging.",
      preferredDate: nextWorkingDate(2), preferredSlot: "11:00", preferredLocale: "en",
      whatsappConsent: true, termsAccepted: true, images: [], clientRequestId: `e2e_${phone}`,
    },
  });
  const body = (await res.json()) as { ok: boolean; data: { code: string; bookingId: string } };
  if (!body.ok) throw new Error(`createBooking failed: ${JSON.stringify(body)}`);
  return body.data;
}

/** Reads the OTP the Auth emulator generated for a phone sign-in. */
export async function latestOtp(request: APIRequestContext, e164: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const res = await request.get(`${AUTH_EMULATOR}/emulator/v1/projects/${PROJECT}/verificationCodes`);
    const { verificationCodes = [] } = (await res.json()) as { verificationCodes?: { phoneNumber: string; code: string }[] };
    const hit = verificationCodes.filter((c) => c.phoneNumber === e164).at(-1);
    if (hit) return hit.code;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`No OTP issued for ${e164}`);
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByTestId("login-submit").click();
}

export async function signInAsAdmin(page: Page) {
  await signIn(page, ADMIN.email, ADMIN.password);
  await page.waitForURL("**/admin/dashboard");
}
