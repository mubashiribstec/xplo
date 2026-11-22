import { type NextRequest } from "next/server";
import { ok, err } from "@/lib/http";
import { isAuthorizedCron } from "@/lib/cron-auth";
import {
  expireInvites,
  expireListings,
  expireReservations,
  notifyExpiringListings,
  refreshJobRecommendations,
  sendSearchDigests,
} from "@/core/maintenance/jobs";

export const dynamic = "force-dynamic";
// Recommendations walk every discoverable candidate; give the run room.
export const maxDuration = 300;

const JOBS = {
  expireListings,
  expireInvites,
  expireReservations,
  notifyExpiringListings,
  sendSearchDigests,
  refreshJobRecommendations,
} as const;

/**
 * GET /api/cron/daily — every maintenance job, one after another.
 *
 * The one URL both schedulers call: Vercel Cron (vercel.json, sends
 * `Authorization: Bearer $CRON_SECRET`) and the cron service in
 * docker-compose.yml (sends `x-cron-secret`). A failing job is logged and the
 * rest still run; the response says which ones failed.
 */
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) return err("Forbidden", 403);

  const results: Record<string, unknown> = {};
  const failed: string[] = [];
  for (const [name, job] of Object.entries(JOBS)) {
    const started = Date.now();
    try {
      results[name] = { ...(await job()), ms: Date.now() - started };
    } catch (e) {
      failed.push(name);
      results[name] = { error: e instanceof Error ? e.message : String(e) };
      console.error(JSON.stringify({ level: "error", msg: "cron job failed", job: name, error: String(e) }));
    }
  }
  console.log(JSON.stringify({ level: "info", msg: "daily maintenance", failed, results }));
  return ok({ results, failed });
}
