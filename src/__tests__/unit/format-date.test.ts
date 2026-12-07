import { describe, it, expect, afterEach } from "vitest";
import { formatDate, formatDateTime } from "@/lib/format-date";

// 2026-12-05 20:30 UTC is already 6 December in Pakistan (UTC+5). A bare
// toLocaleDateString() printed the 5th on the UTC server and the 6th in a
// Pakistani browser, which is the hydration mismatch (#418) this fixes.
const NEAR_MIDNIGHT = "2026-12-05T20:30:00.000Z";

describe("formatDate / formatDateTime", () => {
  const originalTZ = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTZ;
  });

  it("prints the Pakistan calendar date whatever the machine's time zone", () => {
    process.env.TZ = "UTC";
    const onServer = formatDate(NEAR_MIDNIGHT);
    process.env.TZ = "Asia/Karachi";
    const inBrowser = formatDate(NEAR_MIDNIGHT);
    process.env.TZ = "America/New_York";
    const elsewhere = formatDate(NEAR_MIDNIGHT);
    expect(onServer).toBe(inBrowser);
    expect(elsewhere).toBe(inBrowser);
    expect(onServer).toContain("06");
  });

  it("keeps extra options such as a short month", () => {
    expect(formatDate(NEAR_MIDNIGHT, { day: "numeric", month: "short", year: "numeric" })).toMatch(/6 Dec 2026/);
  });

  it("formats date and time in Pakistan time", () => {
    process.env.TZ = "UTC";
    const a = formatDateTime(NEAR_MIDNIGHT);
    process.env.TZ = "Asia/Karachi";
    const b = formatDateTime(NEAR_MIDNIGHT);
    expect(a).toBe(b);
    expect(a).toMatch(/1:30/);
  });

  it("accepts Date objects and timestamps", () => {
    const d = new Date(NEAR_MIDNIGHT);
    expect(formatDate(d)).toBe(formatDate(d.getTime()));
  });
});
