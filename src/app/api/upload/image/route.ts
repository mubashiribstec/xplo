import { type NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, err, parseError } from '@/lib/http';
import { requireSession, getUserId } from '@/core/auth/session';
import { putObject, getPublicUrl } from '@/core/adapters/storage';
import { detectMimeType, processImage, MAX_IMAGE_SIZE } from '@/core/media/pipeline';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/rate-limit';

const purposeSchema = z.enum(['profile_photo', 'banner', 'listing_image']);
const listingIdSchema = z.string().cuid();

const dimensionMap: Record<string, { maxWidth: number; maxHeight: number }> = {
  profile_photo: { maxWidth: 512, maxHeight: 512 },
  banner:        { maxWidth: 1200, maxHeight: 400 },
  listing_image: { maxWidth: 1200, maxHeight: 900 },
};

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession().catch(() => null);
    if (!session) return err('Unauthorized', 401);
    const userId = getUserId(session);
    const isAdmin = (session.user as { role?: string }).role === 'ADMIN';

    // Resizing is CPU-heavy: cap it per user.
    const limited = await rateLimit(`upload:image:${userId}`, 60, 3600);
    if (!limited.allowed) return err('Too many uploads. Please try again later.', 429);

    const { searchParams } = new URL(req.url);
    const purposeResult = purposeSchema.safeParse(searchParams.get('purpose'));
    if (!purposeResult.success) return err('Invalid purpose', 422);
    const purpose = purposeResult.data;

    const rawListingId = searchParams.get('listingId');
    if (purpose === 'listing_image' && !rawListingId) {
      return err('listingId is required for listing_image', 422);
    }

    // Validate listingId format to prevent path traversal
    let listingId: string | null = null;
    if (rawListingId) {
      const parsed = listingIdSchema.safeParse(rawListingId);
      if (!parsed.success) return err('Invalid listingId', 422);
      listingId = parsed.data;
    }

    // Verify the user owns the listing they're uploading images to
    if (purpose === 'listing_image' && listingId) {
      const listing = await prisma.listing.findUnique({
        where: { id: listingId },
        include: { sellerProfile: { select: { userId: true } } },
      });
      if (!listing) return err('Listing not found', 404);
      if (!listing.sellerProfile || (listing.sellerProfile.userId !== userId && !isAdmin)) {
        return err('Forbidden', 403);
      }
    }

    const form = await req.formData();
    const file = form.get('file') as File | null;
    if (!file) return err('No file provided', 422);

    if (file.size > MAX_IMAGE_SIZE) return err('File exceeds 10 MB limit', 422);

    const buf = Buffer.from(await file.arrayBuffer());
    const mime = detectMimeType(buf);
    if (!mime || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
      return err('Unsupported file type. Must be JPEG, PNG, or WebP', 422);
    }

    const dims = dimensionMap[purpose];
    const processed = await processImage(buf, dims);

    let key: string;
    if (purpose === 'profile_photo') {
      key = `photos/${userId}/${crypto.randomUUID()}.webp`;
    } else if (purpose === 'banner') {
      key = `banners/${userId}/${crypto.randomUUID()}.webp`;
    } else {
      key = `listings/${listingId}/${crypto.randomUUID()}.webp`;
    }

    await putObject('public', key, processed.data, processed.contentType);
    const url = getPublicUrl(key);

    return ok({ key, url, width: processed.width, height: processed.height });
  } catch (e) { return parseError(e); }
}
