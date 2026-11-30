import { test as base, expect, type Page } from "@playwright/test";

/** Fails the test on any console error, page error or failed same-origin request. */
export const test = base.extend<{ issues: string[] }>({
  issues: async ({ page }, use) => {
    const issues: string[] = [];
    page.on("console", (m) => {
      // Browsers log every non-2xx fetch; 401s from privileged APIs are the expected Phase 1 result.
      if (m.type() === "error" && !/status of 401/.test(m.text()))
        issues.push(`console: ${m.text()}`);
    });
    page.on("pageerror", (e) => issues.push(`pageerror: ${e.message}`));
    page.on("response", (r) => {
      const url = new URL(r.url());
      // 401s from privileged APIs are the expected, honest Phase 1 response.
      if (
        url.host === new URL(page.url() || "http://127.0.0.1").host &&
        r.status() >= 400 &&
        !url.pathname.startsWith("/api/")
      ) {
        issues.push(`http ${r.status()}: ${url.pathname}`);
      }
    });
    await use(issues);
    expect(issues, issues.join("\n")).toEqual([]);
  },
});

export { expect };

export async function enableDemo(page: Page) {
  const toggle = page.getByTestId("demo-toggle").first();
  if ((await toggle.getAttribute("data-state")) !== "checked") await toggle.click();
  await expect(page.getByTestId("demo-banner")).toBeVisible();
}

export const isMobile = (name: string) => name === "mobile";
