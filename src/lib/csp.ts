/**
 * Content Security Policy for pages, applied per request in src/proxy.ts.
 *
 * A fresh nonce per page request. Next.js reads it from the request's CSP
 * header and puts it on its own scripts (node_modules/next/dist/docs/01-app/
 * 02-guides/content-security-policy.md); 'strict-dynamic' lets those load the
 * rest. No 'unsafe-inline' or 'unsafe-eval' for scripts in production — React
 * needs eval only in development. Styles keep 'unsafe-inline': the UI still
 * uses inline style attributes throughout. JSON-LD <script> blocks are data,
 * not script, and need no nonce.
 */
export function contentSecurityPolicy(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.supabase.co https://*.googleusercontent.com",
    "connect-src 'self' https://*.supabase.co",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** 128 random bits, base64 — runs on Node and on Workers. */
export function newNonce(): string {
  return btoa(crypto.randomUUID());
}
