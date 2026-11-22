import { type NextRequest } from "next/server";
import { err } from "@/lib/http";
import { requireSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { canAccessChatRoom, roomChannel } from "@/core/messaging/rooms";
import { subscribe } from "@/core/realtime/bus";

// A long-lived stream: never cached, and allowed to run for the 5-minute
// window the handler itself closes at (clients reconnect and catch up). On
// Vercel this is the function's max duration; on Docker it has no effect.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SSE_TIMEOUT_MS = 5 * 60 * 1000;
const HEARTBEAT_MS = 15_000;

export async function GET(req: NextRequest) {
  const session = await requireSession().catch(() => null);
  if (!session) return err("Unauthorized", 401);
  const userId = getUserId(session);
  const userRole = (session.user as { role?: string }).role;

  const roomId = req.nextUrl.searchParams.get("roomId");
  if (!roomId) return err("roomId is required", 400);

  const room = await prisma.chatRoom.findUnique({ where: { id: roomId } });
  if (!room) return err("Room not found", 404);
  if (!canAccessChatRoom(room, userId, userRole)) {
    return err("Forbidden", 403);
  }

  const bannedAt = (session.user as { bannedAt?: string | null }).bannedAt;
  if (bannedAt && room.contextType !== "ADMIN_DM") {
    return err("Account suspended", 403);
  }

  const encoder = new TextEncoder();
  const channel = roomChannel(roomId);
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
      // Stop reverse proxies (nginx, etc.) from buffering the stream, which
      // otherwise withholds events until the connection closes.
      "X-Accel-Buffering": "no",
    },
  });
}
