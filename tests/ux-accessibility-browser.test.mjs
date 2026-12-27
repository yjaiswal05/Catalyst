import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "@playwright/test";

const viewports = [
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

function localBaseUrl() {
  const address = process.env.CATALYST_BROWSER_TEST_URL;
  assert.ok(address, "Set CATALYST_BROWSER_TEST_URL to a local test server.");
  const url = new URL(address);
  assert.ok(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "The test server must be local.");
  return url;
}

test("sign-in and signup forms fit required viewports with usable controls", async () => {
  const base = localBaseUrl();
  const browser = await chromium.launch();
  try {
    for (const viewport of viewports) {
      const context = await browser.newContext({ viewport });
      try {
        const page = await context.newPage();
        for (const route of [
          { path: "/login", heading: "Welcome back", title: "Sign in | Catalyst", button: "Sign in" },
          { path: "/signup", heading: "Start your journey", title: "Create an account | Catalyst", button: "Create account" },
        ]) {
          await page.goto(new URL(route.path, base).href);
          await page.getByRole("heading", { name: route.heading }).waitFor({ state: "visible" });
          assert.equal(await page.title(), route.title);
          await page.getByRole("button", { name: route.button }).waitFor({ state: "visible" });
          const layout = await page.evaluate(() => ({
            documentWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            controls: [...document.querySelectorAll("form input, form button")].map((control) => {
              const rect = control.getBoundingClientRect();
              return { left: rect.left, right: rect.right, height: rect.height };
            }),
          }));
          assert.equal(layout.documentWidth, layout.clientWidth, `${route.path} overflows horizontally at ${viewport.width}px`);
          assert.ok(layout.controls.length > 0);
          for (const control of layout.controls) {
            assert.ok(control.left >= 0 && control.right <= viewport.width + 1, `${route.path} has a control outside the viewport`);
            assert.ok(control.height >= 40, `${route.path} has a control shorter than 40px`);
          }
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test("signup validation is keyboard operable and announced", async () => {
  const base = localBaseUrl();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await page.goto(new URL("/signup", base).href);
    await page.getByLabel("Full name").focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "email");

    await page.getByLabel("Full name").fill("Sample User");
    await page.getByLabel("Email address").fill("sample@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("password-123");
    await page.getByLabel("Confirm password").fill("password-456");
    await page.getByLabel("Confirm password").press("Enter");
    const alert = page.locator("form [role=alert]");
    await alert.waitFor({ state: "visible" });
    assert.equal(await alert.textContent(), "Passwords do not match.");
  } finally {
    await browser.close();
  }
});

test("authentication provider errors are shown as safe actionable copy", async () => {
  const base = localBaseUrl();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    let requestSeen = false;
    await page.route("**/auth/v1/token**", async (route) => {
      requestSeen = true;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ code: "unexpected_error", message: "internal database details" }),
      });
    });
    await page.goto(new URL("/login", base).href);
    await page.getByLabel("Email address").fill("sample@example.invalid");
    await page.getByLabel("Password").fill("password-123");
    await page.getByRole("button", { name: "Sign in" }).click();
    const alert = page.locator("form [role=alert]");
    await alert.waitFor({ state: "visible" });
    assert.equal(requestSeen, true);
    assert.equal(await alert.textContent(), "We couldn't sign you in. Please try again.");
  } finally {
    await browser.close();
  }
});
