import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "@playwright/test";

test("anonymous users are redirected from admin and student pages", async () => {
  const address = process.env.CATALYST_BROWSER_TEST_URL;
  assert.ok(address, "Set CATALYST_BROWSER_TEST_URL to a local test server.");
  const url = new URL(address);
  assert.ok(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "The test server must be local.");
  const browser = await chromium.launch();
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport });
      try {
        const page = await context.newPage();
        for (const path of ["/admin", "/admin/questions", "/admin/questions/editor", "/admin/questions/sets", "/admin/questions/review/00000000-0000-0000-0000-000000000000", "/dashboard", "/practice"]) {
          await page.goto(new URL(path, url).href);
          await page.waitForURL(/\/login$/);
          await page.getByRole("heading", { name: "Welcome back" }).waitFor({ state: "visible" });
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});
