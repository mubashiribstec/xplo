/**
 * Who may review what, now that Xplosale handles no payments.
 *
 * Reviews used to require a completed on-site purchase. With no money going
 * through the site there is no purchase record, so eligibility is proof of
 * contact instead: the reviewer and the seller have a chat about the listing
 * in which the seller replied. That ties every review to a real conversation
 * about a specific listing (one review per listing per author) without
 * implying Xplosale took part in the deal.
 */

import { prisma } from "@/lib/prisma";

/**
 * Listing ids (among [listingIds] if given) that [buyerId] discussed with
 * [sellerUserId] in a listing chat where the seller has replied.
 */
export async function contactedListingIds(
  buyerId: string,
  sellerUserId: string,
  listingIds?: string[],
): Promise<string[]> {
  if (buyerId === sellerUserId) return [];
  const rooms = await prisma.chatRoom.findMany({
    where: {
      contextType: "LISTING",
      ...(listingIds ? { contextId: { in: listingIds } } : {}),
      OR: [
        { participantAId: buyerId, participantBId: sellerUserId },
        { participantAId: sellerUserId, participantBId: buyerId },
      ],
      messages: { some: { senderId: sellerUserId } },
    },
    select: { contextId: true, createdAt: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return [...new Set(rooms.map((r) => r.contextId))];
}
