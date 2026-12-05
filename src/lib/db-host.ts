/**
 * Supabase shared-pooler host resolution.
 *
 * A Supabase region can run several pooler clusters (aws-0-<region>,
 * aws-1-<region>, …) and a project is reachable through only one of them —
 * the right host can't be derived from the region. The production build
 * (scripts/netlify-db-check.ts) probes the region's clusters and records the
 * one that knows this project in src/generated/db-host.json. That file is
 * bundled here, so runtime connections use the verified host with no extra
 * round trip, even if DATABASE_URL names the wrong cluster.
 */
import verified from "@/generated/db-host.json";

const POOLER_HOST = /^aws-(\d+)-([a-z0-9-]+)\.pooler\.supabase\.com$/;
const MAX_CLUSTER_INDEX = 3;

/** True for Supabase shared-pooler hostnames like aws-1-ap-south-1.pooler.supabase.com. */
export function isPoolerHost(host: string): boolean {
  return POOLER_HOST.test(host);
}

/**
 * Pooler hosts to try for a configured host: the configured one first, then
 * the region's other cluster indexes. Non-pooler hosts return just themselves.
 */
export function poolerCandidates(host: string): string[] {
  const m = POOLER_HOST.exec(host);
  if (!m) return [host];
  const region = m[2];
  const others = Array.from({ length: MAX_CLUSTER_INDEX + 1 }, (_, i) => `aws-${i}-${region}.pooler.supabase.com`)
    .filter((h) => h !== host);
  return [host, ...others];
}

/**
 * Returns DATABASE_URL with its host swapped for the build-verified pooler
 * host when they differ (same region only). Any other URL passes through.
 */
export function withVerifiedPoolerHost(url: string): string {
  const host = (verified as { poolerHost?: string | null }).poolerHost;
  if (!host) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const current = POOLER_HOST.exec(parsed.hostname);
  const target = POOLER_HOST.exec(host);
  if (!current || !target || current[2] !== target[2] || parsed.hostname === host) return url;
  parsed.hostname = host;
  return parsed.toString();
}
