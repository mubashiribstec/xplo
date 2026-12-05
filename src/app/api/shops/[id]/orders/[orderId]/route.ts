/**
 * PATCH /api/shops/[id]/orders/[orderId] — shopkeeper updates order status
 * GET   /api/shops/[id]/orders/[orderId] — get single order (owner or customer)
 */

import { type NextRequest } from "next/server";
import { z } from "zod";
import { ok, err, parseError } from "@/lib/http";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { accrueCommissionForOrder } from "@/verticals/shops/commission";
import { canTransitionOrder } from "@/verticals/shops/orders";
import { createNotification } from "@/core/messaging/rooms";

const patchSchema = z.object({
  status: z.enum(["CONFIRMED", "PREPARING", "READY", "COMPLETED", "CANCELLED"]),
});

type Params = { params: Promise<{ id: string; orderId: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session) return err("Unauthorized", 401);
    const userId = getUserId(session);

    const { id: shopId, orderId } = await params;
    const shop = await prisma.shop.findUnique({
      where: { id: shopId },
      select: { ownerUserId: true, billingMode: true, commissionRate: true, name: true },
    });
    if (!shop) return err("Shop not found", 404);
    if (shop.ownerUserId !== userId) return err("Forbidden", 403);

    const order = await prisma.shopOrder.findUnique({
      where: { id: orderId, shopId },
      select: { status: true, totalAmount: true, customerId: true },
    });
    if (!order) return err("Order not found", 404);

    const body = await req.json() as unknown;
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) return err("Invalid status", 422);

    const { status } = parsed.data;
    if (!canTransitionOrder(order.status, status))
      return err(`Cannot transition from ${order.status} to ${status}`, 422);

    const updated = await prisma.$transaction(async (tx) => {
      // Conditional on the status we validated against, so two concurrent
      // requests (e.g. COMPLETED and CANCELLED) can't both apply.
      const { count } = await tx.shopOrder.updateMany({
        where: { id: orderId, shopId, status: order.status },
        data: { status },
      });
      if (count === 0) return null;
      // Commission-billed shops accrue a platform fee once an order completes.
      if (status === "COMPLETED" && shop.billingMode === "COMMISSION") {
        await accrueCommissionForOrder(tx, { id: orderId, shopId, totalAmount: order.totalAmount }, shop);
      }
      return { id: orderId, status };
    });
    if (!updated) return err("This order was updated by someone else — refresh and try again.", 409);

    const STATUS_TEXT: Record<string, string> = {
      CONFIRMED: "has been confirmed",
      PREPARING: "is being prepared",
      READY: "is ready",
      COMPLETED: "is complete",
      CANCELLED: "was cancelled",
    };
    await createNotification(order.customerId, "ADMIN", {
      title: `Your order from ${shop.name} ${STATUS_TEXT[status] ?? "was updated"}`,
      body: `Order #${orderId.slice(-6).toUpperCase()}`,
      linkUrl: "/me/orders",
    }).catch(() => {});

    return ok(updated);
  } catch (e) {
    return parseError(e);
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session) return err("Unauthorized", 401);
    const userId = getUserId(session);

    const { id: shopId, orderId } = await params;
    const order = await prisma.shopOrder.findUnique({
      where: { id: orderId, shopId },
      include: {
        items: { include: { product: { select: { name: true, images: { take: 1 } } } } },
        shop:  { select: { name: true, ownerUserId: true, bankName: true, bankAccountTitle: true,
                            bankAccountNumber: true, jazzcashNumber: true, easipaisaNumber: true } },
        customer: { select: { name: true, phone: true } },
      },
    });

    if (!order) return err("Order not found", 404);
    if (order.customerId !== userId && order.shop.ownerUserId !== userId)
      return err("Forbidden", 403);

    return ok(order);
  } catch (e) {
    return parseError(e);
  }
}
