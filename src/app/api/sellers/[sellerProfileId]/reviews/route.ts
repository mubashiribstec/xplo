import { type NextRequest } from "next/server";
import { z } from "zod";
import { ok, err, parseError } from "@/lib/http";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { contactedListingIds } from "@/verticals/marketplace/review-eligibility";

const createSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().max(1000).optional(),
  transactionRef: z.string().cuid().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ sellerProfileId: string }> }
) {
  try {
    const { sellerProfileId } = await params;

    const { searchParams } = req.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const limit = Math.min(20, Math.max(1, parseInt(searchParams.get("limit") ?? "10", 10) || 10));

    const [reviews, total, sellerProfile] = await Promise.all([
      prisma.sellerReview.findMany({
        where: { sellerProfileId },
        include: {
          author: { select: { id: true, name: true, image: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.sellerReview.count({ where: { sellerProfileId } }),
      prisma.sellerProfile.findUnique({
        where: { id: sellerProfileId },
        select: { sellerRatingAvg: true, sellerRatingCount: true },
      }),
    ]);

    if (!sellerProfile) return err("Seller not found", 404);

    return ok({
      reviews,
      total,
      page,
      pages: Math.ceil(total / limit),
      ratingAvg: sellerProfile.sellerRatingAvg,
      ratingCount: sellerProfile.sellerRatingCount,
    });
  } catch (e) {
    return parseError(e);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ sellerProfileId: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return err("Unauthorized", 401);
    const userId = getUserId(session);

    const { sellerProfileId } = await params;

    const body = await req.json() as unknown;
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return err("Validation error", 422, parsed.error.flatten().fieldErrors);

    const { rating, body: reviewBody, transactionRef } = parsed.data;

    // Fetch the target seller profile
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { id: sellerProfileId },
      select: { id: true, userId: true, badges: true, sellerRatingAvg: true, sellerRatingCount: true },
    });
    if (!sellerProfile) return err("Seller not found", 404);

    // Cannot review own profile
    if (sellerProfile.userId === userId) {
      return err("You cannot review your own seller profile", 403);
    }

    // Every review is tied to one listing the author discussed with this seller
    // in chat (and the seller replied) — Xplosale handles no payments, so there
    // is no purchase to point at. The listing id is the review's transactionRef;
    // without a concrete ref the unique key (seller, author, transactionRef)
    // would allow unlimited NULL-ref reviews.
    const sellerListings = await prisma.listing.findMany({
      where: { sellerProfileId, ...(transactionRef ? { id: transactionRef } : {}) },
      select: { id: true },
      take: 500,
    });
    const contacted = await contactedListingIds(userId, sellerProfile.userId, sellerListings.map((l) => l.id));
    if (contacted.length === 0) {
      return err(
        transactionRef
          ? "You haven't chatted with this seller about that listing"
          : "You can review a seller after chatting with them about one of their listings",
        422,
      );
    }
    const reviewed = await prisma.sellerReview.findMany({
      where: { sellerProfileId, authorId: userId, transactionRef: { in: contacted } },
      select: { transactionRef: true },
    });
    const reviewedRefs = new Set(reviewed.map((r) => r.transactionRef));
    const listingRef = contacted.find((id) => !reviewedRefs.has(id));
    if (!listingRef) return err("You have already reviewed this seller for that listing", 409);

    const review = await prisma.sellerReview.create({
      data: {
        sellerProfileId,
        authorId: userId,
        rating,
        body: reviewBody ?? null,
        transactionRef: listingRef,
      },
    });

    // Recalculate aggregate ratings
    const agg = await prisma.sellerReview.aggregate({
      where: { sellerProfileId },
      _avg: { rating: true },
      _count: { rating: true },
    });

    const newAvg = agg._avg.rating ?? 0;
    const newCount = agg._count.rating;

    // Determine badges to award
    const existingBadges: string[] = sellerProfile.badges ?? [];

    // Fetch verificationStatus for TRUSTED badge check
    const sellerUser = await prisma.user.findUnique({
      where: { id: sellerProfile.userId },
      select: { verificationStatus: true },
    });

    const badgesToAdd: string[] = [];
    if (
      !existingBadges.includes("TRUSTED") &&
      sellerUser?.verificationStatus === "VERIFIED" &&
      newAvg >= 4 &&
      newCount >= 5
    ) {
      badgesToAdd.push("TRUSTED");
    }
    if (!existingBadges.includes("TOP_RATED") && newAvg >= 4.5 && newCount >= 10) {
      badgesToAdd.push("TOP_RATED");
    }

    await prisma.sellerProfile.update({
      where: { id: sellerProfileId },
      data: {
        sellerRatingAvg: newAvg,
        sellerRatingCount: newCount,
        ...(badgesToAdd.length > 0
          ? { badges: { push: badgesToAdd } }
          : {}),
      },
    });

    return ok(review, 201);
  } catch (e) {
    return parseError(e);
  }
}
