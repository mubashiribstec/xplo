/**
 * Best-effort client IP for rate limiting and analytics.
 *
 * Only a header written by the platform in front of the app can be trusted;
 * anything else is whatever the client chose to send. So:
 *
 *  - On Vercel, `x-real-ip`: Vercel's edge sets it from the connection and
 *    replaces any copy the client sent.
 *  - Elsewhere, the header named in `TRUSTED_IP_HEADER`, which the operator
 *    sets to whatever their proxy writes (`x-real-ip` behind the bundled
 *    nginx — docker-compose.yml sets this).
 *  - Otherwise the LAST `x-forwarded-for` hop: the one our own proxy appended.
 */
export function clientIp(
  req: { headers: Headers },
  opts: { vercel?: boolean; trustedHeader?: string } = {},
): string {
  const h = req.headers;
  const onVercel = opts.vercel ?? !!process.env.VERCEL;
  if (onVercel) return h.get("x-real-ip")?.trim() || "unknown";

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
