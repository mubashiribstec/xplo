/**
 * Cloudflare Workers bindings (only when the app runs on Cloudflare via
 * OpenNext). Minimal local types so the app doesn't need workers-types.
 */
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { isCloudflareRuntime } from "@/lib/runtime";

export interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}
export interface R2BucketLike {
  put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string): Promise<void>;
}
export interface XplosaleCloudflareEnv {
  /** Hyperdrive config pointing at Supabase (pooled, TLS handled by Hyperdrive). */
  HYPERDRIVE?: { connectionString: string };
  /** R2 bucket for user uploads (STORAGE_MODE=r2). */
  UPLOADS?: R2BucketLike;
}

/** The current request's Cloudflare env + execution context, or null off Cloudflare. */
export function cloudflareContext(): { env: XplosaleCloudflareEnv; ctx: object } | null {
  if (!isCloudflareRuntime()) return null;
  const c = getCloudflareContext();
  return { env: c.env as unknown as XplosaleCloudflareEnv, ctx: c.ctx as unknown as object };
}

export function uploadsBucket(): R2BucketLike {
  const bucket = cloudflareContext()?.env.UPLOADS;
  if (!bucket) throw new Error("R2 bucket binding UPLOADS is not configured (see wrangler.jsonc)");
  return bucket;
}
