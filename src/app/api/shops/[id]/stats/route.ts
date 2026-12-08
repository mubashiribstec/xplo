import { type NextRequest } from "next/server";
import { ok, err, parseError } from "@/lib/http";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { getEffectivePlan } from "@/verticals/shops/tier";

type Params = { params: Promise<{ id: string }> };

/** GET /api/shops/[id]/stats — at-a-glance dashboard numbers for the shop owner. */
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session) return err("Unauthorized", 401);
    const userId = getUserId(session);

    const { id: shopId } = await params;
    const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { ownerUserId: true } });
    if (!shop) return err("Shop not found", 404);
    if (shop.ownerUserId !== userId) return err("Forbidden", 403);

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [plan, products] = await Promise.all([
      getEffectivePlan(shopId),
      prisma.shopProduct.count({ where: { shopId, isHidden: false } }),
    ]);

    let views: number | null = null;
    if (plan.analytics) {
      const agg = await prisma.shopAnalyticsEvent.aggregate({
        where: { shopId, kind: "VIEW", day: { gte: thirtyDaysAgo } },
        _sum: { count: true },
      });
      views = agg._sum.count ?? 0;
    }

    return ok({
      products,
      views, // null when analytics aren't on the plan
    });
  } catch (e) {
    return parseError(e);
  }
}
