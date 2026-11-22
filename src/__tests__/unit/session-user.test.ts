import { describe, it, expect } from "vitest";
import { ADMIN_MFA_MAX_AGE_SECS, sessionUserFromToken } from "@/core/auth/session-user";

const NOW = 1_800_000_000;

describe("sessionUserFromToken — admin second factor", () => {
  it("holds back ADMIN until the second factor is passed", () => {
    const u = sessionUserFromToken({ id: "a1", role: "ADMIN" }, NOW);
    expect(u.role).toBe("USER");
    expect(u.pendingRole).toBe("ADMIN");
  });

  it("grants ADMIN with a fresh second factor", () => {
    const u = sessionUserFromToken({ id: "a1", role: "ADMIN", mfaAt: NOW - 60 }, NOW);
    expect(u.role).toBe("ADMIN");
    expect(u.pendingRole).toBeNull();
  });

  it("holds ADMIN back again once the second factor is stale", () => {
    const u = sessionUserFromToken({ id: "a1", role: "ADMIN", mfaAt: NOW - ADMIN_MFA_MAX_AGE_SECS - 1 }, NOW);
    expect(u.role).toBe("USER");
    expect(u.pendingRole).toBe("ADMIN");
  });

  it("ignores a second-factor time in the future", () => {
    expect(sessionUserFromToken({ id: "a1", role: "ADMIN", mfaAt: NOW + 3600 }, NOW).role).toBe("USER");
  });

  it("leaves other roles alone and keeps id, ban and sid", () => {
    const u = sessionUserFromToken({ sub: "u1", role: "PARTNER", bannedAt: "2026-01-01T00:00:00.000Z", sid: "s1" }, NOW);
    expect(u).toMatchObject({ id: "u1", role: "PARTNER", pendingRole: null, bannedAt: "2026-01-01T00:00:00.000Z", sid: "s1" });
  });
});
