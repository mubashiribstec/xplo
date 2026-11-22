/**
 * The scheduled maintenance jobs. Each is a plain function so it can run from
 * its own cron route (manual runs, debugging) or all together from
 * /api/cron/daily, which is what the schedulers call: vercel.json on Vercel,
 * the cron service in docker-compose.yml on Docker.
 */
import "server-only";
import { NotificationKind, type User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createNotification } from "@/core/messaging/rooms";
import { computeRecommendations } from "@/verticals/jobs/recommendations/engine";

/** Listings past their expiry date become EXPIRED. */
export async function expireListings() {
  const result = await prisma.listing.updateMany({
    where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
    data: { status: "EXPIRED" },
  });
  return { expired: result.count };
}

/** Invitations to apply that nobody answered become EXPIRED. */
export async function expireInvites() {
  const result = await prisma.inviteToApply.updateMany({
    where: { status: "PENDING", expiresAt: { lt: new Date() } },
    data: { status: "EXPIRED" },
  });
  return { expired: result.count };
}

/** Tell sellers when a listing expires within 7 days (once per window). */
export async function notifyExpiringListings() {

  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  // Find ACTIVE listings expiring within 7 days that haven't been notified recently
  const listings = await prisma.listing.findMany({
    where: {
      status: "ACTIVE",
      expiresAt: { gte: now, lte: in7Days },
    },
    select: {
      id: true,
      title: true,
      expiresAt: true,
      sellerProfile: { select: { userId: true } },
    },
    take: 500,
  });

  // One reminder per listing per expiry window. Dedupe on what we actually
  // create (kind ADMIN + payload.type), in a single query for all listings.
  const recent = listings.length
    ? await prisma.notification.findMany({
        where: {
          kind: "ADMIN",
          userId: { in: [...new Set(listings.map((l) => l.sellerProfile.userId))] },
          payload: { path: ["type"], equals: "LISTING_EXPIRY_SOON" },
          createdAt: { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) },
        },
        select: { payload: true },
      })
    : [];
  const alreadyNotified = new Set(recent.map((n) => (n.payload as { listingId?: string } | null)?.listingId));

  const toCreate = listings
    .filter((l) => !alreadyNotified.has(l.id))
    .map((listing) => {
      const daysLeft = Math.max(1, Math.ceil((listing.expiresAt!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
      return {
        userId: listing.sellerProfile.userId,
        kind: "ADMIN" as const,
        payload: {
          type: "LISTING_EXPIRY_SOON",
          listingId: listing.id,
          title: `Your listing expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`,
          body: listing.title,
          linkUrl: `/me/listings/${listing.id}/edit`,
          daysLeft,
          expiresAt: listing.expiresAt!.toISOString(),
        },
      };
    });
  if (toCreate.length) await prisma.notification.createMany({ data: toCreate });
  const notified = toCreate.length;

  return { notified, checked: listings.length };
}

/** Saved-search digests, daily or weekly per the user's choice. */
export async function sendSearchDigests() {

  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  // Process in batches of 500 to avoid loading the full table into memory
  const BATCH_SIZE = 500;
  let cursor: string | undefined;
  let processed = 0;

  while (true) {
    const searches = await prisma.savedSearch.findMany({
      where: { frequency: { not: "OFF" } },
      take: BATCH_SIZE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: "asc" },
    });

    if (searches.length === 0) break;
    cursor = searches[searches.length - 1].id;

    for (const search of searches) {
      const isDue =
        search.frequency === "DAILY"
          ? search.lastSentAt === null || search.lastSentAt < oneDayAgo
          : search.frequency === "WEEKLY"
          ? search.lastSentAt === null || search.lastSentAt < sevenDaysAgo
          : false;

      if (!isDue) continue;

      await prisma.notification.create({
        data: {
          userId: search.userId,
          kind: NotificationKind.SAVED_SEARCH_DIGEST,
          payload: {
            message: `New results for your saved search: ${search.name}`,
            searchId: search.id,
            vertical: search.vertical,
            queryJson: search.queryJson,
          },
        },
      });

      await prisma.savedSearch.update({
        where: { id: search.id },
        data: { lastSentAt: now },
      });

      processed++;
    }

    if (searches.length < BATCH_SIZE) break;
  }

  return { processed };
}

const RESERVATION_BATCH = 500;

/**
 * Lapse HELD reservations past expiresAt. A HELD reservation blocks every
 * other buyer from the listing, so one nobody completes or disputes must end
 * on its own. EXPIRED is terminal, and the partial unique index only covers
 * HELD, so the listing is free again.
 */
export async function expireReservations() {

  const now = new Date();
  const due = await prisma.escrowTransaction.findMany({
    where: { status: "HELD", expiresAt: { lt: now } },
    select: { id: true, buyerId: true, sellerId: true, listingId: true },
    take: RESERVATION_BATCH,
  });

  let expired = 0;
  for (const reservation of due) {
    // Conditional write: a buyer confirming or disputing at the same moment
    // wins, and this one changes nothing.
    const result = await prisma.escrowTransaction.updateMany({
      where: { id: reservation.id, status: "HELD" },
      data: { status: "EXPIRED" },
    });
    if (result.count === 0) continue;
    expired += 1;

    const payload = {
      escrowId: reservation.id,
      listingId: reservation.listingId,
      body: "The reservation on this listing expired, so it is open to other buyers again.",
    };
    await Promise.all([
      createNotification(reservation.buyerId, "OFFER", payload),
      createNotification(reservation.sellerId, "OFFER", payload),
    ]);
  }

  return { expired, more: due.length === RESERVATION_BATCH };
}

const RECOMMENDATION_BATCH_SIZE = parseInt(process.env.RECOMMENDATION_BATCH_SIZE ?? "200", 10);

/** Score active jobs for discoverable candidates and notify strong matches. */
export async function refreshJobRecommendations() {

  let processedProfiles = 0;
  let totalRecommendations = 0;
  let cursor: string | undefined;

  while (true) {
    // G3: select only the fields we actually need — don't fetch full User record
    const profiles = await prisma.jobSeekerProfile.findMany({
      where: { recruiterDiscoverable: true },
      take: RECOMMENDATION_BATCH_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { id: "asc" },
      select: {
        id: true,
        userId: true,
        headline: true,
        summary: true,
        currentRoleTitle: true,
        openToWork: true,
        resumeUrl: true,
        expectedSalaryMin: true,
        expectedSalaryMax: true,
        currency: true,
        recruiterDiscoverable: true,
        preferredRemoteType: true,
        preferredRegionIds: true,
        doNotRecommendCompanyIds: true,
      },
    });

    if (profiles.length === 0) break;
    cursor = profiles[profiles.length - 1].id;

    // G2: fetch jobs ONCE per batch (not per profile), cap at 200 most-recent active jobs
    const allActiveJobs = await prisma.jobPosting.findMany({
      where: { status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    // Batch-load all applied job IDs for the whole profile page in one query
    const profileIds = profiles.map((p) => p.id);
    const batchApplications = await prisma.application.findMany({
      where: { jobSeekerId: { in: profileIds } },
      select: { jobSeekerId: true, jobPostingId: true },
    });
    const appsByProfile = new Map<string, Set<string>>();
    for (const app of batchApplications) {
      if (!appsByProfile.has(app.jobSeekerId)) appsByProfile.set(app.jobSeekerId, new Set());
      appsByProfile.get(app.jobSeekerId)!.add(app.jobPostingId);
    }

    for (const profile of profiles) {
      const appliedJobIds = appsByProfile.get(profile.id) ?? new Set<string>();

      // Filter the already-fetched job list by region preference
      const preferredRegionIds = Array.isArray(profile.preferredRegionIds)
        ? (profile.preferredRegionIds as string[])
        : [];
      const relevantJobs = allActiveJobs.filter((j) =>
        preferredRegionIds.length === 0
          ? j.remoteType === "REMOTE"
          : preferredRegionIds.includes(j.regionId) || j.remoteType === "REMOTE"
      );

      // computeRecommendations expects JobSeekerProfile & { user: User }
      // The engine body never reads any user.* fields, so we supply an empty stub.
      const profileWithUser = { ...profile, user: {} as User };

      const scored = await computeRecommendations(profileWithUser, relevantJobs, appliedJobIds);
      if (scored.length === 0) {
        processedProfiles++;
        continue;
      }

      // G1: batch lookup of existing recommendations instead of one findUnique per job
      const jobIds = scored.map((s) => s.jobPostingId);
      const existingRecs = await prisma.jobRecommendation.findMany({
        where: { jobSeekerId: profile.id, jobPostingId: { in: jobIds } },
        select: { id: true, jobPostingId: true },
      });
      const existingMap = new Map(existingRecs.map((r) => [r.jobPostingId, r.id]));

      const toUpdate = scored.filter((s) => existingMap.has(s.jobPostingId));
      const toCreate = scored.filter((s) => !existingMap.has(s.jobPostingId));

      // Batch update existing recommendations
      if (toUpdate.length > 0) {
        await Promise.all(
          toUpdate.map((s) =>
            prisma.jobRecommendation.update({
              where: { id: existingMap.get(s.jobPostingId)! },
              data: { score: s.score, reasons: s.reasons },
            })
          )
        );
      }

      // Batch create new recommendations
      if (toCreate.length > 0) {
        const created = await prisma.jobRecommendation.createManyAndReturn({
          data: toCreate.map((s) => ({
            jobSeekerId: profile.id,
            jobPostingId: s.jobPostingId,
            score: s.score,
            reasons: s.reasons,
          })),
          select: { id: true, jobPostingId: true, score: true },
        });
        totalRecommendations += created.length;

        // Batch notifications for high-score new recommendations
        const highScore = created.filter((r) => r.score >= 0.5);
        if (highScore.length > 0) {
          await Promise.all(
            highScore.map((r) =>
              prisma.notification.create({
                data: {
                  userId: profile.userId,
                  kind: "JOB_RECOMMENDED",
                  payload: {
                    recommendationId: r.id,
                    jobPostingId: r.jobPostingId,
                    score: r.score,
                  },
                },
              })
            )
          );
          await prisma.jobRecommendation.updateMany({
            where: { id: { in: highScore.map((r) => r.id) } },
            data: { sentAt: new Date() },
          });
        }
      }

      processedProfiles++;
    }

    if (profiles.length < RECOMMENDATION_BATCH_SIZE) break;
  }

  return { processed: processedProfiles, recommendations: totalRecommendations };
}
