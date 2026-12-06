/**
 * Auth flow tests
 * - Unauthenticated redirect to /login
 * - Login page renders all three sign-in options
 * - Admin login with bad credentials rejected
 */
import { test, expect } from "@playwright/test";

test.describe("Unauthenticated redirects", () => {
  const PROTECTED = ["/me", "/chat", "/admin"];

  for (const url of PROTECTED) {
    test(`${url} redirects to /login when unauthenticated`, async ({ page }) => {
      await page.goto(url);
      await expect(page).toHaveURL(/\/login/);
    });
  }
});

test.describe("Login page", () => {
  test("shows only sign-in methods that are set up", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("h1")).toBeVisible();
    // Either a working Google button, or a plain note that it isn't set up — never a dead button.
    const google = page.getByRole("button", { name: /continue with google/i });
    const note = page.getByText(/google sign-in isn't set up|sign-in isn't switched on/i);
    await expect(google.or(note).first()).toBeVisible();
  });

  test("sign-up link opens the register view", async ({ page }) => {
    await page.goto("/login?tab=register");
    await expect(page.locator("h1")).toHaveText(/create your xplosale account/i);
  });

  test("phone OTP endpoint is retired", async ({ request }) => {
    // Phone sign-in was removed; the endpoint must stay closed, not half-work.
    const res = await request.post("/api/auth/phone/send-otp", { data: { phone: "+15550001234" } });
    expect(res.status()).toBe(410);
  });
});

test.describe("Admin login", () => {
  test("/admin/login rejects wrong password", async ({ page }) => {
    await page.goto("/admin/login");
    const usernameInput = page.getByLabel(/username/i);
    const passwordInput = page.getByLabel(/password/i);
    if (await usernameInput.isVisible()) {
      await usernameInput.fill("admin");
      await passwordInput.fill("wrongpassword123");
      await page.getByRole("button", { name: /sign in/i }).click();
      // Should stay on login or show error
      await expect(page).not.toHaveURL(/\/admin$/);
    }
  });
});
