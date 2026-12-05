// Sliding-window rate limiter backed by Upstash Redis (via ioredis), with an
// in-memory fallback when Redis isn't configured
// Usage: const result = await rateLimit("otp:send:+92...", 3, 3600);

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number; // Unix seconds
}

// Lazy import to avoid loading ioredis during build
async function getKv() {
  const { kv } = await import("@/core/adapters/kv");
  return kv;
}

declare global {
  var __rateLimitMem: Map<string, number[]> | undefined;
}

// Per-instance fallback when Redis isn't configured. Limits are enforced per
// serverless instance rather than globally — acceptable without Redis.
function memoryRateLimit(key: string, limit: number, windowMs: number, now: number): RateLimitResult {
  const store = (globalThis.__rateLimitMem ??= new Map<string, number[]>());
  const hits = (store.get(key) ?? []).filter((t) => t > now - windowMs);
  hits.push(now);
  store.set(key, hits);
  return {
    allowed: hits.length <= limit,
    remaining: Math.max(0, limit - hits.length),
    resetAt: Math.floor((now + windowMs) / 1000),
  };
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const kv = await getKv();
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  if (!kv) return memoryRateLimit(key, limit, windowMs, now);
  const windowStart = now - windowMs;
  const redisKey = `rl:${key}`;

  // Sliding window: store timestamps as sorted set members
  const pipeline = kv.pipeline();
  pipeline.zremrangebyscore(redisKey, 0, windowStart);
  pipeline.zadd(redisKey, now, `${now}-${Math.random()}`);
  pipeline.zcard(redisKey);
  pipeline.expire(redisKey, windowSeconds + 1);
  const results = await pipeline.exec();

  // zcard count INCLUDES the entry we just zadded (the current request),
  // so the current request is allowed when the running total is within limit.
  const count = (results?.[2]?.[1] as number) ?? 0;
  const resetAt = Math.floor((now + windowMs) / 1000);

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAt,
  };
}
