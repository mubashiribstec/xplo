/**
 * Phase 1 security checks (audit S-01, S-03, S-06, S-07).
 */
import { test, expect } from "@playwright/test";
import { ADMIN_AUTH, ADMIN_PENDING_2FA_AUTH, BASIC_AUTH } from "./helpers/auth";

test.describe("Payments", () => {
  test.use({ storageState: BASIC_AUTH });

  test("the removed payment routes are gone", async ({ request }) => {
    // Xplosale takes no payments: mock checkout, the billing webhook and shop
    // checkout were deleted, not just switched off.
    for (const [method, path] of [
      ["GET", "/api/billing/mock-confirm?session=mock_x_1&shopId=x&success=%2F"],
      ["POST", "/api/billing/webhook"],
      ["POST", "/api/shops/any-shop/checkout"],
      ["POST", "/api/escrow"],
    ] as const) {
      const res = await request.fetch(path, { method, maxRedirects: 0 });
      expect(res.status(), `${method} ${path}`).toBe(404);
    }
  });

  test("account deletion needs the typed confirmation", async ({ request }) => {
    const res = await request.delete("/api/account", { data: {} });
    expect(res.status()).toBe(422);
  });
});

test.describe("Content Security Policy", () => {
  test("pages carry a per-request nonce on every server-rendered script", async ({ request }) => {
    const res = await request.get("/");
    const csp = res.headers()["content-security-policy"] ?? "";
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce, csp).toBeTruthy();
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("'strict-dynamic'");

    // Every executable <script> in the HTML carries this request's nonce;
    // JSON-LD blocks are data and need none. Chunks Next loads later are
    // trusted through 'strict-dynamic'.
    const html = await res.text();
    const tags = html.match(/<script\b[^>]*>/g) ?? [];
    const executable = tags.filter((t) => !/type="application\/ld\+json"/.test(t));
    expect(executable.length).toBeGreaterThan(0);
    for (const tag of executable) expect(tag).toContain(`nonce="${nonce}"`);

    const again = await request.get("/");
    expect(again.headers()["content-security-policy"]).not.toBe(csp);
  });

  test("pages run under the policy without violations", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (msg) => {
      if (/Content Security Policy/i.test(msg.text())) violations.push(msg.text());
    });
    for (const path of ["/", "/m", "/jobs", "/shops", "/login"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    expect(violations).toEqual([]);
  });
});

test.describe("Admin two-factor sign-in", () => {
  test.describe("before the second factor", () => {
    test.use({ storageState: ADMIN_PENDING_2FA_AUTH });

    test("admin pages send the admin to /admin/2fa", async ({ page }) => {
      await page.goto("/admin/users");
      await expect(page).toHaveURL(/\/admin\/2fa\?callbackUrl=%2Fadmin%2Fusers/);
      await expect(page.getByRole("heading", { name: /two-factor sign-in/i })).toBeVisible();
    });

    test("admin APIs refuse the session", async ({ request }) => {
      const res = await request.get("/api/admin/users");
      expect(res.status()).toBe(403);
    });

    test("a wrong code is refused", async ({ request }) => {
      await request.post("/api/admin/2fa/setup");
      const res = await request.post("/api/admin/2fa/verify", { data: { code: "000000" } });
      expect([401, 429]).toContain(res.status());
    });
  });

  test.describe("after the second factor", () => {
    test.use({ storageState: ADMIN_AUTH });

    test("admin APIs work", async ({ request }) => {
      const res = await request.get("/api/admin/users");
      expect(res.status()).toBe(200);
    });
  });
});

test.describe("Service worker", () => {
  test.use({ storageState: BASIC_AUTH });

  test("never stores private pages", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.goto("/me");
    await page.waitForLoadState("networkidle");

    const cached = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        for (const req of await cache.keys()) urls.push(new URL(req.url).pathname);
      }
      return urls;
    });
    expect(cached).toContain("/offline.html");
    expect(cached.filter((p) => p === "/" || p.startsWith("/me") || p.startsWith("/admin") || p.startsWith("/chat"))).toEqual([]);
  });
});
