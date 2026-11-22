import { type NextRequest } from "next/server";
import { ok, err, parseError } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { createNotification } from "@/core/messaging/rooms";

const BATCH = 500;

/**
 * GET /api/cron/expire-reservations — lapse HELD reservations past expiresAt.
 *
 * A HELD reservation blocks every other buyer from the listing, so one that
 * nobody completes or disputes must end on its own. EXPIRED is terminal, and
 * the partial unique index only covers HELD, so the listing is free again.
 * Run daily with the `x-cron-secret` header (cloudflare-worker.ts).
 */
export async function GET(req: NextRequest) {
  try {
    if (!isAuthorizedCron(req)) {
      return err("Forbidden", 403);
    }

    const now = new Date();
    const due = await prisma.escrowTransaction.findMany({
      where: { status: "HELD", expiresAt: { lt: now } },
      select: { id: true, buyerId: true, sellerId: true, listingId: true },
      take: BATCH,
    });

    let expired = 0;
    for (const reservation of due) {
      // Conditional write: a buyer confirming or disputing at the same moment
      // wins, and this one changes nothing.
      const result = await prisma.escrowTransaction.updateMany({
        where: { id: reservation.id, status: "HELD" },
        data: { status: "EXPIRED" },
      });
      if (result.count === 0) continue;
      expired += 1;

      const payload = {
        escrowId: reservation.id,
        listingId: reservation.listingId,
        body: "The reservation on this listing expired, so it is open to other buyers again.",
      };
      await Promise.all([
        createNotification(reservation.buyerId, "OFFER", payload),
        createNotification(reservation.sellerId, "OFFER", payload),
      ]);
    }

    return ok({ expired, more: due.length === BATCH });
  } catch (e) {
    return parseError(e);
  }
}
