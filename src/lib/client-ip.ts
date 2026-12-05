/**
 * Best-effort client IP for rate limiting and analytics.
 *
 * The FIRST X-Forwarded-For entry is whatever the client sent, so it can't be
 * trusted. Prefer headers set by the platform itself (Netlify's
 * x-nf-client-connection-ip; x-real-ip from the bundled nginx), otherwise
 * use the LAST X-Forwarded-For hop, which our own proxy appended.
 */
export function clientIp(req: { headers: Headers }): string {
  const h = req.headers;
  const platform = h.get("x-nf-client-connection-ip") ?? h.get("x-real-ip");
  if (platform) return platform.trim();
  const fwd = h.get("x-forwarded-for");
  if (fwd) {
    const hops = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1]!;
  }
  return "unknown";
}
