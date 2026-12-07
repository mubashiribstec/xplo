/**
 * Regression tests for the follow-up fixes from the live check of 5e477f3:
 * Report button, honest sign-in copy, admin on phones, /network, Urdu.
 */
import { test, expect, type Page } from "@playwright/test";
import { ADMIN_AUTH, BASIC_AUTH, TEST_USERS } from "./helpers/auth";

const TEST_DB =
  process.env.TEST_DATABASE_URL ?? "postgresql://xplosale_test:xplosale_test@localhost:5432/xplosale_test";
const LISTING_ID = "e2e-report-listing-01";
const LISTING_TITLE = "E2E report target bicycle";

async function db() {
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DB }) });
}

async function noHorizontalScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(1);
}

// An active listing owned by the verified user, so the basic user and
// visitors are not its owner.
test.beforeAll(async () => {
  const prisma = await db();
  try {
    const region = await prisma.region.findFirstOrThrow({ select: { id: true } });
    const seller = await prisma.sellerProfile.upsert({
      where: { userId: TEST_USERS.verified.id },
      update: {},
      create: { userId: TEST_USERS.verified.id },
      select: { id: true },
    });
    await prisma.listingReport.deleteMany({ where: { listingId: LISTING_ID } });
    await prisma.listing.upsert({
      where: { id: LISTING_ID },
      update: { status: "ACTIVE" },
      create: {
        id: LISTING_ID,
        sellerProfileId: seller.id,
        regionId: region.id,
        category: "vehicles",
        title: LISTING_TITLE,
        description: "Listing created by the e2e suite to test reporting.",
        price: 15000,
        status: "ACTIVE",
      },
    });
  } finally {
    await prisma.$disconnect();
  }
});

test.describe("Report a listing", () => {
  test("a visitor sees Report and is offered sign-in or email", async ({ page }) => {
    await page.goto(`/m/${LISTING_ID}`);
    await page.getByTestId("report-listing").click();
    const box = page.getByTestId("report-signin");
    await expect(box).toBeVisible();
    await expect(box.getByRole("link", { name: /sign in to report/i })).toHaveAttribute(
      "href",
      `/login?callbackUrl=${encodeURIComponent(`/m/${LISTING_ID}`)}`,
    );
    const mail = box.getByRole("link", { name: /email/i });
    await expect(mail).toHaveAttribute("href", /^mailto:.+\?subject=.*body=.*%2Fm%2Fe2e-report-listing-01/);
  });

  test.describe("signed in", () => {
    test.use({ storageState: BASIC_AUTH });

    test("a signed-in user can send a report", async ({ page }) => {
      await page.goto(`/m/${LISTING_ID}`);
      await page.getByTestId("report-listing").click();
      await page.getByRole("dialog").getByRole("combobox").selectOption("MISLEADING");
      await page.getByRole("button", { name: /submit report/i }).click();
      await expect(page.getByText(/report submitted/i)).toBeVisible();
    });
  });

  test.describe("admin", () => {
    test.use({ storageState: ADMIN_AUTH });

    test("the report shows on /admin/reports", async ({ page }) => {
      await page.goto("/admin/reports");
      await expect(page.getByText(LISTING_TITLE).first()).toBeVisible();
    });
  });
});

test.describe("Sign-in copy", () => {
  // CI and this suite run without Google or email sign-in configured.
  for (const url of ["/", "/guide"]) {
    test(`${url} does not promise Google or email sign-in`, async ({ page }) => {
      await page.goto(url);
      const text = (await page.locator("main").first().innerText()).toLowerCase();
      expect(text).not.toMatch(/sign in with google|google or an email|email link/);
      expect(text).toMatch(/without an account/);
    });
  }
});

test.describe("Admin on a phone (540px)", () => {
  test.use({ storageState: ADMIN_AUTH, viewport: { width: 540, height: 900 } });

  const PAGES = [
    "/admin", "/admin/audit", "/admin/companies", "/admin/errors", "/admin/escrow",
    "/admin/jobs", "/admin/listings", "/admin/notifications", "/admin/partners",
    "/admin/plans", "/admin/platform", "/admin/reports", "/admin/security",
    "/admin/shops", "/admin/shops/applications", "/admin/shops/reports",
    "/admin/support", "/admin/tests", "/admin/users", "/admin/verifications",
  ];

  test("no admin page scrolls sideways", async ({ page }) => {
    for (const url of PAGES) {
      await page.goto(url);
      await noHorizontalScroll(page, url);
    }
  });

  test("the menu opens, navigates and closes", async ({ page }) => {
    await page.goto("/admin");
    const button = page.getByTestId("admin-menu-button");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await page.locator("#admin-mobile-nav").getByRole("link", { name: "Users", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page.getByTestId("admin-topbar")).toContainText("Users");
    await expect(page.getByTestId("admin-menu-button")).toHaveAttribute("aria-expanded", "false");
  });

  test("the All Listings and All Shops pills can be tapped", async ({ page }) => {
    await page.goto("/admin/listings");
    await page.getByRole("link", { name: "All Listings" }).click();
    await expect(page).toHaveURL(/tab=all/);
    await page.goto("/admin/shops");
    await page.getByRole("link", { name: "All Shops" }).click();
    await expect(page).toHaveURL(/tab=all/);
  });
});

test.describe("/network", () => {
  test("is a 404 rendered on the server, with the header", async ({ request }) => {
    const res = await request.get("/network");
    expect(res.status()).toBe(404);
    const html = await res.text();
    expect(html).not.toContain("__next_error__");
    expect(html).toMatch(/Page not found/);
    expect(html).toMatch(/<nav/);
  });
});

test.describe("Language", () => {
  test("Urdu switches the page to right-to-left at once", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("combobox", { name: /language/i }).first().selectOption("ur");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl", { timeout: 500 });
    await expect(page.locator("html")).toHaveAttribute("lang", "ur", { timeout: 500 });
  });
});
