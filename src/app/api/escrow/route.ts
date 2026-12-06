import { type NextRequest } from "next/server";
import { z } from "zod";
import { ok, err, parseError } from "@/lib/http";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { reservationExpiry } from "@/verticals/marketplace/escrow";
import { RESERVATIONS_ENABLED } from "@/lib/features";

const schema = z.object({
  listingId: z.string().min(1).max(64),
});

export async function POST(req: NextRequest) {
  try {
    // New reservations only while the feature is switched on; existing ones
    // can still be confirmed, disputed or resolved through the other routes.
    if (!RESERVATIONS_ENABLED) return err("Reservations are not available", 404);
    const session = await getSession();
    if (!session) return err("Unauthorized", 401);
    const buyerId = getUserId(session);

    // A reservation locks a listing, so cap how many a user can open.
    const limited = await rateLimit(`escrow:create:${buyerId}`, 5, 3600);
    if (!limited.allowed) return err("Too many requests", 429);

    const body = await req.json() as unknown;
    const parsed = schema.safeParse(body);
    if (!parsed.success) return err("Validation error", 422, parsed.error.flatten().fieldErrors);

    const { listingId } = parsed.data;

    const listing = await prisma.listing.findUnique({
      where: { id: listingId },
      include: {
        sellerProfile: {
          select: { user: { select: { id: true } } },
        },
      },
    });

    if (!listing) return err("Listing not found", 404);
    if (listing.status !== "ACTIVE") return err("Listing is not active", 422);

    const sellerId = listing.sellerProfile.user.id;
    if (buyerId === sellerId) return err("You cannot reserve your own listing", 422);

    const existing = await prisma.escrowTransaction.findFirst({
      where: { listingId, status: { in: ["HELD", "DISPUTED"] } },
    });
    if (existing) return err("This listing is already reserved", 422);

    let escrow;
    try {
      escrow = await prisma.escrowTransaction.create({
        data: {
          listingId,
          buyerId,
          sellerId,
          amount: listing.price,
          currency: listing.currency,
          expiresAt: reservationExpiry(),
        },
        select: { id: true, status: true, amount: true, currency: true },
      });
    } catch (e) {
      // Partial unique index (listingId WHERE status='HELD') backstops the
      // findFirst check above against concurrent creates.
      if (e && typeof e === "object" && (e as { code?: string }).code === "P2002") {
        return err("This listing is already reserved", 422);
      }
      throw e;
    }

    return ok(
      { escrow: { id: escrow.id, status: escrow.status, amount: escrow.amount.toString(), currency: escrow.currency } },
      201
    );
  } catch (e) {
    return parseError(e);
  }
}
