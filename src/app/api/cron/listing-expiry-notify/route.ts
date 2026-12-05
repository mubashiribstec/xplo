import { type NextRequest } from "next/server";
import { ok, err, parseError } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** GET /api/cron/listing-expiry-notify
 * Notify sellers when their listing expires in ≤7 days.
 * Run daily via cron with Authorization: Bearer <RECOMMENDATION_CRON_SECRET>.
 */
export async function GET(req: NextRequest) {
  try {
    const secret = req.headers.get("x-cron-secret");
    if (!secret || secret !== process.env.RECOMMENDATION_CRON_SECRET) {
      return err("Forbidden", 403);
    }

    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    // Find ACTIVE listings expiring within 7 days that haven't been notified recently
    const listings = await prisma.listing.findMany({
      where: {
        status: "ACTIVE",
        expiresAt: { gte: now, lte: in7Days },
      },
      select: {
        id: true,
        title: true,
        expiresAt: true,
        sellerProfile: { select: { userId: true } },
      },
      take: 500,
    });

    // One reminder per listing per expiry window. Dedupe on what we actually
    // create (kind ADMIN + payload.type), in a single query for all listings.
    const recent = listings.length
      ? await prisma.notification.findMany({
          where: {
            kind: "ADMIN",
            userId: { in: [...new Set(listings.map((l) => l.sellerProfile.userId))] },
            payload: { path: ["type"], equals: "LISTING_EXPIRY_SOON" },
            createdAt: { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) },
          },
          select: { payload: true },
        })
      : [];
    const alreadyNotified = new Set(recent.map((n) => (n.payload as { listingId?: string } | null)?.listingId));

    const toCreate = listings
      .filter((l) => !alreadyNotified.has(l.id))
      .map((listing) => {
        const daysLeft = Math.max(1, Math.ceil((listing.expiresAt!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
        return {
          userId: listing.sellerProfile.userId,
          kind: "ADMIN" as const,
          payload: {
            type: "LISTING_EXPIRY_SOON",
            listingId: listing.id,
            title: `Your listing expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`,
            body: listing.title,
            linkUrl: `/me/listings/${listing.id}/edit`,
            daysLeft,
            expiresAt: listing.expiresAt!.toISOString(),
          },
        };
      });
    if (toCreate.length) await prisma.notification.createMany({ data: toCreate });
    const notified = toCreate.length;

    return ok({ notified, checked: listings.length });
  } catch (e) {
    return parseError(e);
  }
}
