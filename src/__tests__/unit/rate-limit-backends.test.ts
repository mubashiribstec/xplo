import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { rateLimit } from "@/lib/rate-limit";

// Exercises the real limiter (src/lib/rate-limit.ts), not a copy of it.
const saved = { ...process.env };

describe("rateLimit backends", () => {
  beforeEach(() => {
    delete process.env.UPSTASH_REDIS_URL;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    globalThis.__rateLimitMem = undefined;
  });
  afterEach(() => {
    process.env = { ...saved };
    vi.unstubAllGlobals();
  });

  it("uses per-instance memory when no store is configured", async () => {
    for (let i = 0; i < 3; i++) expect((await rateLimit("t:mem", 3, 60)).allowed).toBe(true);
    expect((await rateLimit("t:mem", 3, 60)).allowed).toBe(false);
  });

  it("counts through the Upstash REST store when it is configured", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://kv.example";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token";
    let count = 0;
    const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
      const [cmd] = JSON.parse(init.body) as string[];
      return new Response(JSON.stringify({ result: cmd === "INCR" ? ++count : 1 }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    expect((await rateLimit("t:rest", 2, 60)).allowed).toBe(true);
    expect((await rateLimit("t:rest", 2, 60)).allowed).toBe(true);
    expect((await rateLimit("t:rest", 2, 60)).allowed).toBe(false);
    expect(fetchMock).toHaveBeenCalled();
  });

  it("fails open by default and closed when asked, if the store is down", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://kv.example";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token";
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
    expect((await rateLimit("t:down", 5, 60)).allowed).toBe(true);
    expect((await rateLimit("t:down", 5, 60, { failClosed: true })).allowed).toBe(false);
  });
});
