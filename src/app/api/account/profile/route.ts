import { ok, err, parseError } from "@/lib/http";
import { requireSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { httpUrl } from "@/lib/validators";
import { type NextRequest, after } from "next/server";
import { deleteObject } from "@/core/adapters/storage";

/** The storage key of a profile photo this user uploaded, from its public URL. */
function ownPhotoKey(url: string | null | undefined, userId: string): string | null {
  const match = url ? /(photos\/[^/]+\/[A-Za-z0-9-]+\.webp)(?:[?#].*)?$/.exec(url) : null;
  return match && match[1].startsWith(`photos/${userId}/`) ? match[1] : null;
}

const schema = z.object({
  name: z.string().min(1).max(100).optional(),
  phone: z.string().max(20).optional(),
  image: httpUrl(1000).optional(),
  secondaryPhone: z.string().max(20).optional(),
  whatsapp: z.string().max(20).optional(),
  addressLine: z.string().max(120).optional(),
  city: z.string().max(120).optional(),
  stateProvince: z.string().max(120).optional(),
  postcode: z.string().max(16).optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireSession().catch(() => null);
    if (!session) return err("Unauthorized", 401);
    const userId = getUserId(session);

    const body = await req.json() as unknown;
    const parsed = schema.safeParse(body);
    if (!parsed.success) return err("Validation error", 422, parsed.error.flatten().fieldErrors);
    if (Object.keys(parsed.data).length === 0) return err("Nothing to update", 422);

    const previousImage = parsed.data.image !== undefined
      ? (await prisma.user.findUnique({ where: { id: userId }, select: { image: true } }))?.image
      : undefined;

    try {
      const user = await prisma.user.update({
        where: { id: userId },
        data: parsed.data,
        select: {
          id: true, name: true, phone: true, image: true, email: true,
          secondaryPhone: true, whatsapp: true, addressLine: true, city: true, stateProvince: true, postcode: true,
        },
      });
      // A replaced photo is deleted, not left in storage forever.
      const oldKey = ownPhotoKey(previousImage, userId);
      if (oldKey && oldKey !== ownPhotoKey(user.image, userId)) {
        after(() => deleteObject("public", oldKey).catch(() => {}));
      }
      return ok(user);
    } catch (updateErr) {
      if (updateErr instanceof Error && (updateErr as { code?: string }).code === "P2002") {
        return err("This phone number is already in use", 409);
      }
      throw updateErr;
    }
  } catch (e) { return parseError(e); }
}
