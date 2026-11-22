// Netlify scheduled function: runs the app's daily maintenance endpoints
// (expire listings/invites, expiry reminders, saved-search digests).
// Scheduled functions only run on published production deploys and have a
// 30-second limit, so the heavy job-recommendations batch is not included.
declare const Netlify: { env: { get(key: string): string | undefined } };

const JOBS = [
  "/api/cron/expire-listings",
  "/api/cron/expire-invites",
  "/api/cron/listing-expiry-notify",
  "/api/cron/search-digest",
  "/api/cron/expire-reservations",
];

async function dailyMaintenance(): Promise<void> {
  const base = Netlify.env.get("URL");
  // CRON_SECRET is the current name; the old one is still honoured.
  const secret = Netlify.env.get("CRON_SECRET") || Netlify.env.get("RECOMMENDATION_CRON_SECRET");
  if (!base || !secret) {
    console.warn("[daily-maintenance] URL or CRON_SECRET is not set — skipping");
    return;
  }
  for (const path of JOBS) {
    try {
      const res = await fetch(new URL(path, base), {
        headers: { "x-cron-secret": secret },
        signal: AbortSignal.timeout(7_000),
      });
      console.log(`[daily-maintenance] ${path} → ${res.status}`);
    } catch (e) {
      console.error(`[daily-maintenance] ${path} failed:`, e instanceof Error ? e.message : e);
    }
  }
}

export default dailyMaintenance;

export const config = { schedule: "@daily" };
