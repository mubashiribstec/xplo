import Redis from "ioredis";
import { env } from "@/lib/env";

declare global {
  var __redis: Redis | undefined;
  var __memKv: Map<string, { value: string; expiresAt: number }> | undefined;
}

/**
 * Redis client when UPSTASH_REDIS_URL is configured, otherwise null.
 * Callers should prefer the kvGet/kvSet/kvDel helpers, which fall back to a
 * per-instance in-memory store when Redis isn't available.
 */
export const kv: Redis | null = env.UPSTASH_REDIS_URL
  ? (globalThis.__redis ??= new Redis(env.UPSTASH_REDIS_URL, {
      tls: env.UPSTASH_REDIS_URL.startsWith("rediss://") ? {} : undefined,
      connectTimeout: 8000,
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    }))
  : null;

// In-memory fallback. Not shared across serverless instances — fine for caches
// and short-lived state, which is all kv is used for.
const mem = (globalThis.__memKv ??= new Map());

function memGet(key: string): string | null {
  const entry = mem.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    mem.delete(key);
    return null;
  }
  return entry.value;
}

export async function kvGet(key: string): Promise<string | null> {
  if (kv) return kv.get(key);
  return memGet(key);
}

export async function kvSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  if (kv) {
    await kv.set(key, value, "EX", ttlSeconds);
    return;
  }
  mem.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export async function kvDel(key: string): Promise<void> {
  if (kv) {
    await kv.del(key);
    return;
  }
  mem.delete(key);
}
