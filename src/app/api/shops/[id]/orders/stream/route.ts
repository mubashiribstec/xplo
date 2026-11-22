import { type NextRequest } from "next/server";
import { err } from "@/lib/http";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { subscribe } from "@/core/realtime/bus";
import { shopOrdersChannel } from "@/verticals/shops/orders";

// A long-lived stream: never cached, and allowed to run for the 5-minute
// window the handler itself closes at (clients reconnect and catch up). On
// Vercel this is the function's max duration; on Docker it has no effect.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SSE_TIMEOUT_MS = 5 * 60 * 1000;
const HEARTBEAT_MS = 15_000;

type Params = { params: Promise<{ id: string }> };

/** GET /api/shops/[id]/orders/stream — live order events for the shop owner. */
export async function GET(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return err("Unauthorized", 401);
  const userId = getUserId(session);

  const { id: shopId } = await params;
  const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { ownerUserId: true } });
  if (!shop) return err("Shop not found", 404);
  if (shop.ownerUserId !== userId) return err("Forbidden", 403);

  const encoder = new TextEncoder();
  const channel = shopOrdersChannel(shopId);
  let unsubscribe: (() => void) | undefined;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeatTimer);
        clearTimeout(timeoutTimer);
        unsubscribe?.();
        try { controller.close(); } catch { /* already closed */ }
      };

      unsubscribe = subscribe(channel, (msg) => {
        try {
          controller.enqueue(encoder.encode("data: " + msg + "\n\n"));
        } catch {
          close();
        }
      });

      const heartbeatTimer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": heartbeat\n\n"));
        } catch {
          close();
        }
      }, HEARTBEAT_MS);

      const timeoutTimer = setTimeout(close, SSE_TIMEOUT_MS);
    },
    cancel() {
      unsubscribe?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
