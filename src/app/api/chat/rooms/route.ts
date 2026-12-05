import { type NextRequest } from "next/server";
import { z } from "zod";
import { ok, err, parseError } from "@/lib/http";
import { requireSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { getOrCreateRoom } from "@/core/messaging/rooms";
import { rateLimit } from "@/lib/rate-limit";

const createRoomSchema = z.object({
  // JOB_APPLICATION rooms are created by the apply route and ADMIN_DM rooms by
  // /api/support/room — clients may only open listing or shop conversations.
  contextType: z.enum(["LISTING", "SHOP_INQUIRY"]),
  contextId: z.string().min(1).max(64),
  otherUserId: z.string().min(1).max(64),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession().catch(() => null);
    if (!session) return err("Unauthorized", 401);
    const myUserId = getUserId(session);

    const limited = await rateLimit(`chat:room:${myUserId}`, 10, 3600);
    if (!limited.allowed) return err("Too many requests", 429);

    const body = await req.json();
    const parsed = createRoomSchema.safeParse(body);
    if (!parsed.success) return err("Validation error", 422, parsed.error.flatten().fieldErrors);

    const { contextType, contextId, otherUserId } = parsed.data;
    if (myUserId === otherUserId) return err("Cannot create room with yourself", 400);

    // The other participant must be the listing's seller / the shop's owner.
    const ownerId =
      contextType === "LISTING"
        ? (await prisma.listing.findUnique({
            where: { id: contextId },
            select: { status: true, sellerProfile: { select: { userId: true } } },
          }).then((l) => (l && l.status === "ACTIVE" ? l.sellerProfile.userId : null)))
        : (await prisma.shop.findUnique({
            where: { id: contextId },
            select: { status: true, ownerUserId: true },
          }).then((s) => (s && s.status === "ACTIVE" ? s.ownerUserId : null)));
    if (!ownerId) return err("Not found", 404);
    if (ownerId !== otherUserId) return err("Forbidden", 403);

    const [pA, pB] = [myUserId, otherUserId].sort();
    const room = await getOrCreateRoom(contextType, contextId, pA, pB);
    return ok(room, 200);
  } catch (e) {
    return parseError(e);
  }
}

export async function GET() {
  try {
    const session = await requireSession().catch(() => null);
    if (!session) return err("Unauthorized", 401);
    const userId = getUserId(session);

    const rooms = await prisma.chatRoom.findMany({
      where: {
        OR: [{ participantAId: userId }, { participantBId: userId }],
      },
      include: {
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        participantA: { select: { id: true, name: true } },
        participantB: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return ok(rooms);
  } catch (e) {
    return parseError(e);
  }
}
