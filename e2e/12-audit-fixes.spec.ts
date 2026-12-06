/**
 * Regression tests for the 6 Dec 2026 mobile audit.
 */
import { test, expect, type Page } from "@playwright/test";
import { ADMIN_AUTH, BASIC_AUTH } from "./helpers/auth";

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(1);
}

test.describe("One search", () => {
  test("/search redirects to the marketplace search and keeps the query", async ({ page }) => {
    await page.goto("/search?q=civic");
    await expect(page).toHaveURL(/\/m\?q=civic/);
  });
});

test.describe("Not found", () => {
  test("unknown pages keep the header and footer", async ({ page }) => {
    const res = await page.goto("/this-page-does-not-exist");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: /page not found/i })).toBeVisible();
    await expect(page.locator("header, nav").first()).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
  });

  test("/network is gone", async ({ page }) => {
    const res = await page.goto("/network");
    expect(res?.status()).toBe(404);
  });
});

test.describe("Browsing without an account", () => {
  test("no sign-up pop-up while scrolling", async ({ page }) => {
    await page.goto("/m");
    await page.mouse.wheel(0, 3000);
    await page.waitForTimeout(1500);
    await expect(page.getByText(/join xplosale/i)).toHaveCount(0);
  });

  test("Post a job is visible and sends visitors to sign in first", async ({ page }) => {
    await page.goto("/jobs");
    const cta = page.getByTestId("post-job");
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute("href", /\/login\?callbackUrl=%2Fme%2Femployer%2Fjobs%2Fnew|\/login\?callbackUrl=\/me\/employer\/jobs\/new/);
  });

  test("Save search asks a visitor to sign in", async ({ page }) => {
    await page.goto("/m?q=phone");
    await page.getByRole("button", { name: /save search/i }).first().click();
    const dialog = page.getByTestId("save-search-signin");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("link", { name: /sign in/i })).toHaveAttribute("href", /\/login\?callbackUrl=/);
  });
});

test.describe("Signed-in visitor", () => {
  test.use({ storageState: BASIC_AUTH });

  test("Post a job goes straight to the form", async ({ page }) => {
    await page.goto("/jobs");
    await expect(page.getByTestId("post-job")).toHaveAttribute("href", "/me/employer/jobs/new");
  });
});

test.describe("Marketplace filters", () => {
  test("clear all also clears the search text", async ({ page }) => {
    await page.goto("/m?q=phone&condition=NEW");
    await expect(page.getByTestId("active-filters")).toBeVisible();
    await page.getByRole("button", { name: /clear all/i }).first().click();
    await expect(page).toHaveURL(/\/m(\?)?$/);
    await expect(page.getByTestId("active-filters")).toHaveCount(0);
  });
});

test.describe("Phone widths", () => {
  for (const width of [390, 540, 768]) {
    test(`no sideways scroll at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const url of ["/", "/m", "/jobs", "/shops", "/login"]) {
        await page.goto(url);
        await noHorizontalScroll(page);
      }
    });
  }
});

test.describe("Admin pages", () => {
  test.use({ storageState: ADMIN_AUTH });

  const PAGES = [
    "/admin", "/admin/audit", "/admin/companies", "/admin/errors", "/admin/escrow",
    "/admin/jobs", "/admin/listings", "/admin/notifications", "/admin/partners",
    "/admin/plans", "/admin/platform", "/admin/reports", "/admin/security",
    "/admin/shops", "/admin/shops/applications", "/admin/shops/reports",
    "/admin/support", "/admin/tests", "/admin/users", "/admin/verifications",
  ];

  for (const url of PAGES) {
    test(`${url} opens`, async ({ page }) => {
      const res = await page.goto(url);
      expect(res?.status(), url).toBeLessThan(400);
      await expect(page).toHaveURL(new RegExp(url.replace(/\//g, "\\/") + "$"));
      await expect(page.getByText(/something went wrong|application error/i)).toHaveCount(0);
    });
  }
});
