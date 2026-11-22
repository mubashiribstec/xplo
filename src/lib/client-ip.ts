import { isCloudflareRuntime } from "@/lib/runtime";

/**
 * Best-effort client IP for rate limiting and analytics.
 *
 * Only a header written by the platform in front of the app can be trusted;
 * anything else is whatever the client chose to send. So:
 *
 *  - On Cloudflare Workers, `cf-connecting-ip` and nothing else. Cloudflare
 *    sets it and overwrites a client's copy, while every other header
 *    (`x-real-ip`, `x-nf-client-connection-ip`, `x-forwarded-for`) passes
 *    straight through from the client — trusting those let anyone reset an
 *    IP-keyed limit by changing a header.
 *  - Elsewhere, the header named in `TRUSTED_IP_HEADER`, which the operator
 *    sets to whatever their proxy writes (`x-real-ip` behind the bundled nginx,
 *    `x-nf-client-connection-ip` on Netlify).
 *  - Otherwise the LAST `x-forwarded-for` hop: the one our own proxy appended.
 */
export function clientIp(
  req: { headers: Headers },
  opts: { cloudflare?: boolean; trustedHeader?: string } = {},
): string {
  const h = req.headers;
  const onCloudflare = opts.cloudflare ?? isCloudflareRuntime();
  if (onCloudflare) return h.get("cf-connecting-ip")?.trim() || "unknown";

  const trusted = (opts.trustedHeader ?? process.env.TRUSTED_IP_HEADER ?? "").trim().toLowerCase();
  if (trusted) {
    const value = h.get(trusted)?.trim();
    if (value) return value;
  }

  const fwd = h.get("x-forwarded-for");
  if (fwd) {
    const hops = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1]!;
  }
  return "unknown";
}
