/**
 * One place for the site's address and support contact, so legal pages,
 * structured data, robots.txt and the sitemap never disagree.
 *
 * The address comes from NEXT_PUBLIC_APP_URL (set it to the deployed URL,
 * e.g. https://xplo.amplify.app on the test site).
 */
export const SUPPORT_EMAIL = "contact@xplosole.com";

const FALLBACK_URL = "https://xplosale.com";

/** Absolute origin without a trailing slash, e.g. "https://xplosale.com". */
export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  try {
    return new URL(raw || FALLBACK_URL).origin;
  } catch {
    return FALLBACK_URL;
  }
}

/** Host name for display, e.g. "xplosale.com". */
export function siteHost(): string {
  return new URL(siteUrl()).host;
}

/** Absolute URL for a site path ("/m" → "https://xplosale.com/m"). */
export function absoluteUrl(path = "/"): string {
  return `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}
