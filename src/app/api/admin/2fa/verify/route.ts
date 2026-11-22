import { type NextRequest } from "next/server";
import { z } from "zod";
import { ok, err, parseError } from "@/lib/http";
import { getSession } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { adminForSecondFactor } from "@/core/auth/admin-2fa";
import { decryptTotpSecret, verifyTotp } from "@/lib/totp";
import { logAdminAction } from "@/core/audit";

const schema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") });

/**
 * POST /api/admin/2fa/verify — check a code from the authenticator app.
 *
 * On success it completes enrolment if pending, and records that THIS session
 * (its sid) passed at this moment. The client then calls session.update();
 * the JWT callback sets the session's mfa time only if that record matches
 * the session and is under two minutes old (auth.config.ts).
 */
export async function POST(req: NextRequest) {
  try {
    const admin = await adminForSecondFactor(await getSession());
    if (!admin || !admin.sid) return err("Forbidden", 403);
    if (!admin.totpSecretEnc) return err("Set up two-factor sign-in first", 409);

    const limited = await rateLimit(`admin-2fa:${admin.id}`, 5, 600, { failClosed: true });
    if (!limited.allowed) return err("Too many attempts. Wait a few minutes and try again.", 429);

    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return err("Enter the 6-digit code", 422);

    const counter = verifyTotp(decryptTotpSecret(admin.totpSecretEnc), parsed.data.code, {
      lastUsedCounter: admin.totpLastCounter,
    });
    if (counter === null) return err("That code is not valid. Check the time on your phone and try again.", 401);

    const now = new Date();
    const firstTime = !admin.totpEnabledAt;
    await prisma.user.update({
      where: { id: admin.id },
      data: {
        totpEnabledAt: admin.totpEnabledAt ?? now,
        totpLastCounter: counter,
        mfaSessionId: admin.sid,
        mfaVerifiedAt: now,
      },
    });
    if (firstTime) {
      await logAdminAction({ adminId: admin.id, action: "ENABLE_2FA", targetType: "User", targetId: admin.id });
    }

    return ok({ verified: true });
  } catch (e) {
    return parseError(e);
  }
}
