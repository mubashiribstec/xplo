/**
 * Edge-compatible Upstash Redis REST API wrapper.
 * ioredis uses Node.js TCP sockets and cannot run in the Edge Runtime.
 * This module uses the Upstash REST API via fetch, which works everywhere.
 *
 * Required env vars (optional — middleware degrades gracefully without them):
 *   UPSTASH_REDIS_REST_URL   https://xxx.upstash.io
 *   UPSTASH_REDIS_REST_TOKEN xxxxxxxx
 */

// Read per call, not at module load: on Workers the environment is only
// populated once a request is being handled.
function restConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

/** Whether the Upstash REST store is configured at all. */
export function edgeKvConfigured(): boolean {
  return restConfig() !== null;
}

async function upstashRest(args: (string | number)[]): Promise<unknown> {
  const config = restConfig();
  if (!config) return null;
  const { url: REST_URL, token: REST_TOKEN } = config;
  try {
    const res = await fetch(REST_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${REST_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      // Prevent caching so ban checks are always fresh
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = await res.json() as { result: unknown };
    return json.result;
  } catch {
    return null;
  }
}

export async function edgeKvGet(key: string): Promise<string | null> {
  const result = await upstashRest(["GET", key]);
  return typeof result === "string" ? result : null;
}

// Set a key only if it doesn't exist (NX) — used for per-minute throttling
export async function edgeKvSetNx(key: string, value: string, ttlSeconds: number): Promise<void> {
  await upstashRest(["SET", key, value, "EX", ttlSeconds, "NX"]);
}

// Atomic counter for fixed-window rate limiting. Returns the running count, or
// null when the REST KV is not configured/reachable (callers MUST fail open).
export async function edgeKvIncr(key: string, ttlSeconds: number): Promise<number | null> {
  const count = await upstashRest(["INCR", key]);
  if (typeof count !== "number") return null;
  // Set the expiry only on the first hit so the window slides forward cleanly.
  if (count === 1) await upstashRest(["EXPIRE", key, ttlSeconds]);
  return count;
}
