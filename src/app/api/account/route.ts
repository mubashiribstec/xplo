import { type NextRequest } from "next/server";
import { after } from "next/server";
import { z } from "zod";
import { ok, err, parseError } from "@/lib/http";
import { requireSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { deletePrefix, type StorageBucket } from "@/core/adapters/storage";

const schema = z.object({
  // The settings page asks the person to type DELETE; the server checks it too,
  // so a stray or forged request cannot erase an account.
  confirm: z.literal("DELETE"),
});

/**
 * DELETE /api/account — permanently delete the signed-in user's account.
 *
 * Xplosale handles no payments, so nothing open blocks deletion: shop orders
 * are only enquiries now, and the person's shops' orders are removed with them.
 * Rows cascade through the schema's onDelete rules; stored files — identity
 * documents, CVs, photos, listing and shop images — are deleted after the
 * response, so they do not outlive the account. The Super Admin cannot be
 * deleted. The client signs out after this succeeds.
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await requireSession().catch(() => null);
    if (!session) return err("Unauthorized", 401);
    const userId = getUserId(session);

    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return err('Type DELETE to confirm', 422);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        isSuperAdmin: true,
        sellerProfile: { select: { listings: { select: { id: true } } } },
        shops: { select: { id: true } },
      },
    });
    if (!user) return err("Account not found", 404);
    if (user.isSuperAdmin) return err("The Super Admin account cannot be deleted.", 409);

    const shopIds = user.shops.map((s) => s.id);

    const folders: Array<[StorageBucket, string]> = [
      ["public", `photos/${userId}`],
      ["public", `banners/${userId}`],
      ["private", `cnic/${userId}`],
      ["private", `passport/${userId}`],
      ["private", `resumes/${userId}`],
      ...(user.sellerProfile?.listings ?? []).map((l): [StorageBucket, string] => ["public", `listings/${l.id}`]),
      ...shopIds.map((id): [StorageBucket, string] => ["public", `shops/${id}`]),
    ];

    await prisma.$transaction([
      // Order items point at shop products with ON DELETE RESTRICT, so the
      // shops' old orders go first; the rest cascades from the user row.
      prisma.shopOrder.deleteMany({ where: { shopId: { in: shopIds } } }),
      prisma.user.delete({ where: { id: userId } }),
    ]);

    after(async () => {
      for (const [bucket, folder] of folders) {
        await deletePrefix(bucket, folder).catch((e) => {
          console.error(JSON.stringify({ level: "error", msg: "account file cleanup failed", folder, error: String(e) }));
        });
      }
    });

    return ok({ deleted: true });
  } catch (e) {
    return parseError(e);
  }
}
