import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";

/**
 * The account behind a session that is an admin, whether or not it has passed
 * its second factor yet — the only caller allowed into /api/admin/2fa/*.
 * Role is re-read from the database: the token may be minutes old.
 */
export async function adminForSecondFactor(session: Session | null) {
  const user = session?.user as { id?: string; role?: string; pendingRole?: string | null; sid?: string | null } | undefined;
  if (!user?.id || (user.role !== "ADMIN" && user.pendingRole !== "ADMIN")) return null;
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      role: true,
      bannedAt: true,
      username: true,
      email: true,
      totpSecretEnc: true,
      totpEnabledAt: true,
      totpLastCounter: true,
    },
  });
  if (!dbUser || dbUser.role !== "ADMIN" || dbUser.bannedAt) return null;
  return { ...dbUser, sid: user.sid ?? null };
}
