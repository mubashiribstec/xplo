/**
 * Browser-side clean-up for sign-out.
 *
 * The service worker (public/sw.js) keeps only public, hashed assets, but an
 * older version cached whole pages. Deleting every cache other than the
 * current static one on sign-out means nothing private survives on a shared
 * device, whichever worker version wrote it.
 */
const STATIC_CACHE_PREFIX = "xplosale-static-";

export async function clearPrivateCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith(STATIC_CACHE_PREFIX)).map((k) => caches.delete(k)));
  } catch {
    // Cache storage can be unavailable (private mode); nothing to clear then.
  }
}

/** Clear private caches, then sign out. */
export async function signOutAndClear(signOut: (opts: { callbackUrl: string }) => Promise<unknown>): Promise<void> {
  await clearPrivateCaches();
  await signOut({ callbackUrl: "/" });
}
