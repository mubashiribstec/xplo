// Rate limiter with three backends, chosen per call:
//
//  1. Redis over TCP (ioredis) when UPSTASH_REDIS_URL is set — a sliding window
//     over a sorted set. The bundled Docker Redis, or Upstash on Vercel.
//  2. The Upstash REST API (src/core/adapters/kv.edge.ts) when only
//     UPSTASH_REDIS_REST_URL/TOKEN are set — a fixed window with INCR.
//  3. Per-instance memory, when neither store is configured. Fine on a single
//     Docker server; on Vercel each function instance has its own memory, so
//     configure (1) or (2) there.
//
// `failClosed` decides what happens when a configured store cannot be reached:
// by default the request is allowed (a Redis hiccup must not take the site
// down), but sign-in, admin bootstrap and outbound email deny instead.
//
// Usage: const result = await rateLimit("admin-login:user:alice", 8, 600, { failClosed: true });

import { edgeKvIncr, edgeKvConfigured } from "@/core/adapters/kv.edge";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number; // Unix seconds
}

export interface RateLimitOptions {
  /** Deny when the configured store is unreachable instead of allowing. */
  failClosed?: boolean;
}

// Lazy import to avoid loading ioredis during build or when Redis is unused.
async function getRedis() {
  const { kv } = await import("@/core/adapters/kv");
  return kv;
}

declare global {
  var __rateLimitMem: Map<string, number[]> | undefined;
  var __rateLimitWarned: boolean | undefined;
}

// Per-instance fallback when no shared store is configured.
export function memoryRateLimit(key: string, limit: number, windowMs: number, now: number): RateLimitResult {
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

function unavailable(limit: number, now: number, windowMs: number, opts: RateLimitOptions): RateLimitResult {
  return {
    allowed: !opts.failClosed,
    remaining: opts.failClosed ? 0 : limit,
    resetAt: Math.floor((now + windowMs) / 1000),
  };
}

async function restRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  now: number,
  opts: RateLimitOptions,
): Promise<RateLimitResult> {
  const windowMs = windowSeconds * 1000;
  // Fixed window: one counter per key per window.
  const bucket = Math.floor(now / windowMs);
  const count = await edgeKvIncr(`rl:${key}:${bucket}`, windowSeconds + 1);
  if (count === null) return unavailable(limit, now, windowMs, opts);
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAt: Math.floor(((bucket + 1) * windowMs) / 1000),
  };
}

async function redisRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  now: number,
  opts: RateLimitOptions,
): Promise<RateLimitResult> {
  const kv = await getRedis();
  const windowMs = windowSeconds * 1000;
  if (!kv) return memoryRateLimit(key, limit, windowMs, now);

  try {
    // Sliding window: store timestamps as sorted set members.
    const redisKey = `rl:${key}`;
    const pipeline = kv.pipeline();
    pipeline.zremrangebyscore(redisKey, 0, now - windowMs);
    pipeline.zadd(redisKey, now, `${now}-${Math.random()}`);
    pipeline.zcard(redisKey);
    pipeline.expire(redisKey, windowSeconds + 1);
    const results = await pipeline.exec();

    // zcard INCLUDES the entry just added (the current request).
    const count = results?.[2]?.[1];
    if (typeof count !== "number") return unavailable(limit, now, windowMs, opts);
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAt: Math.floor((now + windowMs) / 1000),
    };
  } catch {
    return unavailable(limit, now, windowMs, opts);
  }
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  opts: RateLimitOptions = {},
): Promise<RateLimitResult> {
  const now = Date.now();

  if (!process.env.UPSTASH_REDIS_URL) {
    if (edgeKvConfigured()) return restRateLimit(key, limit, windowSeconds, now, opts);
    if (process.env.VERCEL && !globalThis.__rateLimitWarned) {
      globalThis.__rateLimitWarned = true;
      console.warn(
        "[rate-limit] No Redis configured: limits are per function instance and do not hold on Vercel",
      );
    }
    return memoryRateLimit(key, limit, windowSeconds * 1000, now);
  }

  return redisRateLimit(key, limit, windowSeconds, now, opts);
}
