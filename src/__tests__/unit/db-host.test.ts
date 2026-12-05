import { describe, it, expect, vi, beforeEach } from "vitest";

const verified = vi.hoisted(() => ({ poolerHost: null as string | null }));
vi.mock("@/generated/db-host.json", () => ({ default: verified }));

import { isPoolerHost, poolerCandidates, withVerifiedPoolerHost } from "@/lib/db-host";

const URL_AWS1 = "postgresql://prisma.ref:secret@aws-1-ap-south-1.pooler.supabase.com:6543/postgres";

describe("isPoolerHost", () => {
  it("recognises Supabase shared-pooler hosts", () => {
    expect(isPoolerHost("aws-0-ap-south-1.pooler.supabase.com")).toBe(true);
    expect(isPoolerHost("aws-12-eu-central-1.pooler.supabase.com")).toBe(true);
  });
  it("rejects other hosts", () => {
    expect(isPoolerHost("db.ref.supabase.co")).toBe(false);
    expect(isPoolerHost("postgres")).toBe(false);
    expect(isPoolerHost("aws-1-ap-south-1.pooler.supabase.com.evil.com")).toBe(false);
  });
});

describe("poolerCandidates", () => {
  it("tries the configured host first, then the region's other clusters", () => {
    const c = poolerCandidates("aws-1-ap-south-1.pooler.supabase.com");
    expect(c[0]).toBe("aws-1-ap-south-1.pooler.supabase.com");
    expect(c).toContain("aws-0-ap-south-1.pooler.supabase.com");
    expect(c).toContain("aws-2-ap-south-1.pooler.supabase.com");
    expect(new Set(c).size).toBe(c.length);
    expect(c.every((h) => h.endsWith("-ap-south-1.pooler.supabase.com"))).toBe(true);
  });
  it("returns non-pooler hosts unchanged", () => {
    expect(poolerCandidates("postgres")).toEqual(["postgres"]);
  });
});

describe("withVerifiedPoolerHost", () => {
  beforeEach(() => {
    verified.poolerHost = null;
  });

  it("passes the URL through when nothing was verified", () => {
    expect(withVerifiedPoolerHost(URL_AWS1)).toBe(URL_AWS1);
  });

  it("swaps in the verified cluster for the same region, keeping credentials", () => {
    verified.poolerHost = "aws-0-ap-south-1.pooler.supabase.com";
    const out = new URL(withVerifiedPoolerHost(URL_AWS1));
    expect(out.hostname).toBe("aws-0-ap-south-1.pooler.supabase.com");
    expect(out.username).toBe("prisma.ref");
    expect(out.password).toBe("secret");
    expect(out.port).toBe("6543");
  });

  it("never swaps across regions or onto non-pooler URLs", () => {
    verified.poolerHost = "aws-0-eu-west-1.pooler.supabase.com";
    expect(withVerifiedPoolerHost(URL_AWS1)).toBe(URL_AWS1);
    verified.poolerHost = "aws-0-ap-south-1.pooler.supabase.com";
    const local = "postgresql://xplosale:pw@postgres:5432/xplosale";
    expect(withVerifiedPoolerHost(local)).toBe(local);
  });

  it("tolerates malformed URLs", () => {
    verified.poolerHost = "aws-0-ap-south-1.pooler.supabase.com";
    expect(withVerifiedPoolerHost("not a url")).toBe("not a url");
  });
});
