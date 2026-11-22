import { type NextRequest } from "next/server";
import { ok, err, parseError } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { isAuthorizedCron } from "@/lib/cron-auth";

export async function GET(req: NextRequest) {
  try {
    if (!isAuthorizedCron(req)) {
      return err("Forbidden", 403);
    }

    const result = await prisma.inviteToApply.updateMany({
      where: {
        status: "PENDING",
        expiresAt: { lt: new Date() },
      },
      data: { status: "EXPIRED" },
    });

    return ok({ expired: result.count });
  } catch (e) {
    return parseError(e);
  }
}
