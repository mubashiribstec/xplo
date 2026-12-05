/**
 * POST /api/shops/[id]/orders/[orderId]/screenshot
 *   Customer uploads a payment screenshot; sets order status to PAYMENT_SUBMITTED.
 * GET  /api/shops/[id]/orders/[orderId]/screenshot
 *   Streams the screenshot to the order's customer or the shop owner only.
 *
 * Payment proofs show account numbers and names, so they live in the PRIVATE
 * bucket and `screenshotUrl` stores the storage key, not a public URL.
 */

import { type NextRequest, NextResponse } from "next/server";
import { ok, err, parseError } from "@/lib/http";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { putObject, getObject, isSafeStorageKey } from "@/core/adapters/storage";
import { detectMimeType, processImage, MAX_IMAGE_SIZE } from "@/core/media/pipeline";

type Params = { params: Promise<{ id: string; orderId: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session) return err("Unauthorized", 401);
    const customerId = getUserId(session);

    const { id: shopId, orderId } = await params;
    const order = await prisma.shopOrder.findUnique({
      where: { id: orderId, shopId },
      select: { id: true, customerId: true, status: true, paymentMethod: true },
    });

    if (!order) return err("Order not found", 404);
    if (order.customerId !== customerId) return err("Forbidden", 403);
    if (order.paymentMethod === "CASH") return err("Cash orders do not require a screenshot", 422);
    if (!["PENDING", "PAYMENT_SUBMITTED"].includes(order.status))
      return err("Cannot upload screenshot in current order status", 422);

    const form = await req.formData();
    const file = form.get("file") as File | null;
    if (!file) return err("No file provided", 422);
    if (file.size > MAX_IMAGE_SIZE) return err("File exceeds 10 MB limit", 422);

    const buf = Buffer.from(await file.arrayBuffer());
    const mime = detectMimeType(buf);
    if (!mime || !["image/jpeg", "image/png", "image/webp"].includes(mime)) {
      return err("Unsupported file type. Must be JPEG, PNG, or WebP", 422);
    }

    const processed = await processImage(buf, { maxWidth: 1200, maxHeight: 1600 });
    const key = `screenshots/${orderId}/${crypto.randomUUID()}.webp`;
    await putObject("private", key, processed.data, processed.contentType);

    // Conditional: if the shopkeeper confirmed/cancelled meanwhile, don't
    // overwrite their status with PAYMENT_SUBMITTED.
    const { count } = await prisma.shopOrder.updateMany({
      where: { id: orderId, shopId, status: { in: ["PENDING", "PAYMENT_SUBMITTED"] } },
      data: { screenshotUrl: key, status: "PAYMENT_SUBMITTED" },
    });
    if (count === 0) return err("This order was updated by the shop — refresh and try again.", 409);

    return ok({ id: orderId, status: "PAYMENT_SUBMITTED", screenshotUrl: `/api/shops/${shopId}/orders/${orderId}/screenshot` });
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
      select: { customerId: true, screenshotUrl: true, shop: { select: { ownerUserId: true } } },
    });
    if (!order || !order.screenshotUrl) return err("Not found", 404);
    if (order.customerId !== userId && order.shop.ownerUserId !== userId) return err("Forbidden", 403);

    // Legacy rows stored a public URL; send viewers there.
    if (!order.screenshotUrl.startsWith("screenshots/") || !isSafeStorageKey(order.screenshotUrl)) {
      return order.screenshotUrl.startsWith("/")
        ? NextResponse.redirect(new URL(order.screenshotUrl, _req.nextUrl.origin))
        : err("Not found", 404);
    }

    const data = await getObject("private", order.screenshotUrl);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": detectMimeType(data) ?? "application/octet-stream",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return parseError(e);
  }
}
