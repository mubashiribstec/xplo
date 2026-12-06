/**
 * Language: English and Urdu only. Urdu switches the page to RTL and the
 * choice survives a reload (NEXT_LOCALE cookie).
 */
import { test, expect } from "@playwright/test";

test.describe("Language switcher", () => {
  test("offers English and Urdu only", async ({ page }) => {
    await page.goto("/");
    const select = page.getByRole("combobox", { name: /language|زبان/i }).first();
    await expect(select).toBeVisible();
    const values = await select.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    expect(values.sort()).toEqual(["en", "ur"]);
  });

  test("Urdu translates the page, sets RTL and persists after reload", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("combobox", { name: /language/i }).first().selectOption("ur");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ur");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("link", { name: "مارکیٹ پلیس" }).first()).toBeVisible();
    // Back to English
    await page.getByRole("combobox", { name: /زبان/ }).first().selectOption("en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });

  test("an old cookie for a removed language falls back to English", async ({ page, context }) => {
    await context.addCookies([{ name: "NEXT_LOCALE", value: "ar", url: "http://localhost:3000" }]);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });
});

test.describe("i18n API", () => {
  test("PATCH /api/account/language rejects an unknown locale", async ({ request }) => {
    const res = await request.patch("/api/account/language", { data: { locale: "klingon" } });
    expect([401, 422]).toContain(res.status());
  });
});
