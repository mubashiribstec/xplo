/**
 * Remove the demo data created by prisma/seed.ts — run before launch.
 *
 *   pnpm db:wipe-demo          # shows what would be deleted, changes nothing
 *   pnpm db:wipe-demo --yes    # deletes it
 *
 * Deletes the demo accounts (prisma/demo-data.ts DEMO_PHONES) and everything
 * they own or wrote: listings, shops and products, companies and their jobs,
 * chats, reviews, reports, orders at demo shops and admin log entries of the
 * demo admin. Everything happens in one transaction: if any row can't be
 * deleted, nothing is.
 *
 * Never touches reference data (regions, plans) or the migrations.
 */
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { sslForDatabaseUrl } from "../src/lib/db-ssl";
import { DEMO_PHONES } from "../prisma/demo-data";

if (existsSync(".env")) process.loadEnvFile(".env");

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "";
if (!connectionString) {
  console.error("DATABASE_URL (or DIRECT_URL) is not set.");
  process.exit(1);
}
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, ssl: sslForDatabaseUrl(connectionString), max: 1 }),
});
const confirmed = process.argv.includes("--yes");

async function main() {
  const users = await prisma.user.findMany({
    where: { phone: { in: [...DEMO_PHONES] } },
    select: { id: true, name: true, phone: true },
  });
  if (users.length === 0) {
    console.log("No demo accounts found — nothing to delete.");
    return;
  }
  const userIds = users.map((u) => u.id);
  const companyIds = (await prisma.company.findMany({ where: { ownerId: { in: userIds } }, select: { id: true } })).map((c) => c.id);
  const shopIds = (await prisma.shop.findMany({ where: { ownerUserId: { in: userIds } }, select: { id: true } })).map((s) => s.id);
  const listingIds = (
    await prisma.listing.findMany({ where: { sellerProfile: { userId: { in: userIds } } }, select: { id: true } })
  ).map((l) => l.id);

  const byUser = { in: userIds };
  const jobWhere = { OR: [{ companyId: { in: companyIds } }, { postedByUserId: byUser }] };
  const roomWhere = { OR: [{ participantAId: byUser }, { participantBId: byUser }] };
  const orderWhere = { OR: [{ shopId: { in: shopIds } }, { customerId: byUser }] };

  const counts = {
    accounts: users.length,
    listings: listingIds.length,
    shops: shopIds.length,
    products: await prisma.shopProduct.count({ where: { shopId: { in: shopIds } } }),
    companies: companyIds.length,
    jobs: await prisma.jobPosting.count({ where: jobWhere }),
    chats: await prisma.chatRoom.count({ where: roomWhere }),
    shopOrders: await prisma.shopOrder.count({ where: orderWhere }),
    adminLogEntries: await prisma.adminActionLog.count({ where: { adminId: byUser } }),
  };

  console.log("Demo accounts:");
  for (const u of users) console.log(`  ${u.phone}  ${u.name ?? ""}`);
  console.log("\nWould delete:");
  for (const [k, v] of Object.entries(counts)) console.log(`  ${k.padEnd(16)} ${v}`);

  if (!confirmed) {
    console.log("\nNothing deleted. Run again with --yes to delete.");
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      // Rows that point at demo accounts or demo content without cascading.
      await tx.shopOrder.deleteMany({ where: orderWhere });
      await tx.message.deleteMany({ where: { senderId: byUser } });
      await tx.chatRoom.deleteMany({ where: roomWhere });
      await tx.adminActionLog.deleteMany({ where: { adminId: byUser } });
      await tx.escrowTransaction.deleteMany({
        where: { OR: [{ buyerId: byUser }, { sellerId: byUser }, { listingId: { in: listingIds } }] },
      });
      await tx.listingReview.deleteMany({ where: { authorId: byUser } });
      await tx.sellerReview.deleteMany({ where: { authorId: byUser } });
      await tx.listingQuestion.deleteMany({ where: { askerId: byUser } });
      await tx.listingReport.deleteMany({ where: { reporterId: byUser } });
      await tx.candidateNote.deleteMany({ where: { authorId: byUser } });
      await tx.testAssignment.deleteMany({ where: { assignedByUserId: byUser } });
      await tx.inviteToApply.deleteMany({ where: { OR: [{ senderUserId: byUser }, { candidateUserId: byUser }] } });
      // Jobs, then the companies (and anyone's employer profile at them).
      await tx.jobPosting.deleteMany({ where: jobWhere });
      await tx.employerProfile.deleteMany({ where: { OR: [{ companyId: { in: companyIds } }, { userId: byUser }] } });
      await tx.company.deleteMany({ where: { id: { in: companyIds } } });
      // Shops cascade to images, products and subscription; accounts cascade
      // to seller profile → listings, sessions, notifications and the rest.
      await tx.shop.deleteMany({ where: { id: { in: shopIds } } });
      await tx.user.deleteMany({ where: { id: byUser } });
    },
    { timeout: 60_000 },
  );

  console.log("\nDemo data deleted.");
}

main()
  .catch((e) => {
    console.error("Wipe failed — nothing was deleted:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
