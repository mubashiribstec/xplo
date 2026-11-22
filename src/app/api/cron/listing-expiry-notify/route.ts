import { type NextRequest } from "next/server";
import { ok, err, parseError } from "@/lib/http";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { notifyExpiringListings } from "@/core/maintenance/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** GET /api/cron/listing-expiry-notify — see notifyExpiringListings(). Normally run by /api/cron/daily. */
export async function GET(req: NextRequest) {
  try {
    if (!isAuthorizedCron(req)) return err("Forbidden", 403);
    return ok(await notifyExpiringListings());
  } catch (e) {
    return parseError(e);
  }
}
