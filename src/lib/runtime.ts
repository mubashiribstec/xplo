/** True when running inside Cloudflare Workers (workerd sets this user agent). */
export function isCloudflareRuntime(): boolean {
  return typeof navigator !== "undefined" && (navigator as { userAgent?: string }).userAgent === "Cloudflare-Workers";
}
