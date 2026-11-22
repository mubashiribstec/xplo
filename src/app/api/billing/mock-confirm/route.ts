import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { mockPaymentsEnabled } from "@/core/adapters/payment";
import { activateSubscription } from "@/verticals/shops/subscription";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { safeInternalPath } from "@/lib/safe-redirect";

/**
 * GET /api/billing/mock-confirm?session=...&shopId=...&success=...
 * Only active when PAYMENT_MOCK=true outside production (mockPaymentsEnabled).
 * Simulates payment confirmation by
 * activating the subscription directly, then redirecting to the success URL.
 */
export async function GET(req: NextRequest) {
  if (!mockPaymentsEnabled()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  const { searchParams } = req.nextUrl;
  const sessionId = searchParams.get("session");
  const shopId = searchParams.get("shopId");
  const successUrl = searchParams.get("success");

  if (!sessionId || !shopId || !successUrl) {
    return NextResponse.json({ error: "Missing params" }, { status: 400 });
  }

  // Validate session ID format: must start with "mock_<shopId>_"
  if (!sessionId.startsWith(`mock_${shopId}_`)) {
    return NextResponse.json({ error: "Invalid session" }, { status: 400 });
  }

  // Require an authenticated owner of this shop. Without this check anyone could
  // activate a free PREMIUM subscription for any shop by guessing the predictable
  // mock session string.
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = getUserId(session);
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { ownerUserId: true },
  });
  if (!shop || shop.ownerUserId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await activateSubscription(shopId, sessionId, "mock");
    // Same-site only — never redirect to an arbitrary URL from the query string.
    // Checkout passes an absolute URL on our own origin; reduce it to its path.
    const fallback = `/shops/manage/${shopId}`;
    let target = fallback;
    try {
      const parsed = new URL(successUrl, req.nextUrl.origin);
      const allowed = new Set([req.nextUrl.origin, new URL(env.NEXTAUTH_URL).origin]);
      if (allowed.has(parsed.origin)) target = safeInternalPath(parsed.pathname + parsed.search, fallback);
    } catch {
      target = fallback;
    }
    return NextResponse.redirect(new URL(target, req.nextUrl.origin));
  } catch {
    return NextResponse.json({ error: "Activation failed" }, { status: 500 });
  }
}
