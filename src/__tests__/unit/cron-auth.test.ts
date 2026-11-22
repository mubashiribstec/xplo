import { describe, it, expect, afterEach } from "vitest";
import { isAuthorizedCron } from "@/lib/cron-auth";

const saved = { ...process.env };
const req = (secret?: string) => ({ headers: new Headers(secret === undefined ? {} : { "x-cron-secret": secret }) });

describe("cron secret", () => {
  afterEach(() => { process.env = { ...saved }; });

  it("accepts CRON_SECRET and the old variable name", () => {
    delete process.env.RECOMMENDATION_CRON_SECRET;
    process.env.CRON_SECRET = "cron-secret-0123456789";
    expect(isAuthorizedCron(req("cron-secret-0123456789"))).toBe(true);
    delete process.env.CRON_SECRET;
    process.env.RECOMMENDATION_CRON_SECRET = "legacy-secret-0123456789";
    expect(isAuthorizedCron(req("legacy-secret-0123456789"))).toBe(true);
  });

  it("refuses a wrong or missing header", () => {
    process.env.CRON_SECRET = "cron-secret-0123456789";
    expect(isAuthorizedCron(req("cron-secret-012345678"))).toBe(false);
    expect(isAuthorizedCron(req())).toBe(false);
  });

  it("refuses everything when no usable secret is set", () => {
    delete process.env.CRON_SECRET;
    delete process.env.RECOMMENDATION_CRON_SECRET;
    expect(isAuthorizedCron(req(""))).toBe(false);
    process.env.CRON_SECRET = "short";
    expect(isAuthorizedCron(req("short"))).toBe(false);
  });

  it("accepts Vercel Cron's Authorization: Bearer header", () => {
    process.env.CRON_SECRET = "cron-secret-0123456789";
    const bearer = (v: string) => ({ headers: new Headers({ authorization: v }) });
    expect(isAuthorizedCron(bearer("Bearer cron-secret-0123456789"))).toBe(true);
    expect(isAuthorizedCron(bearer("Bearer wrong-secret-0123456789"))).toBe(false);
    expect(isAuthorizedCron(bearer("Basic cron-secret-0123456789"))).toBe(false);
  });
});
