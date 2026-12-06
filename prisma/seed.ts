/**
 * Demo data for test deployments. Safe to re-run: everything is an upsert or
 * is skipped when it already exists. Remove it all with `pnpm db:wipe-demo`.
 *
 *   pnpm prisma:seed
 *
 * Needs DATABASE_URL (or DIRECT_URL) in the environment or in .env.
 * Reference data (regions, plans) comes from `pnpm db:deploy`; the seed also
 * upserts the regions it uses, so it works on its own.
 */
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { sslForDatabaseUrl } from "../src/lib/db-ssl";
import { hashPassword } from "../src/lib/password";
import { seedDemoExtras } from "./seed-demo";
import { DEMO_ADMIN_USERNAME } from "./demo-data";

if (existsSync(".env")) process.loadEnvFile(".env");

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "";
const adapter = new PrismaPg({ connectionString, ssl: sslForDatabaseUrl(connectionString) });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Starting seed...");

  // Regions: Lahore sub-areas
  const lahoreRegions = [
    { name: "DHA Phase 1", nameUr: "ڈی ایچ ا۔ فیز 1", slug: "lahore-dha-1", lat: 31.4697, lng: 74.4073 },
    { name: "DHA Phase 2", nameUr: "ڈی ایچ ا۔ فیز 2", slug: "lahore-dha-2", lat: 31.4776, lng: 74.3975 },
    { name: "DHA Phase 3", nameUr: "ڈی ایچ ا۔ فیز 3", slug: "lahore-dha-3", lat: 31.4812, lng: 74.3842 },
    { name: "DHA Phase 4", nameUr: "ڈی ایچ ا۔ فیز 4", slug: "lahore-dha-4", lat: 31.4698, lng: 74.3724 },
    { name: "DHA Phase 5", nameUr: "ڈی ایچ ا۔ فیز 5", slug: "lahore-dha-5", lat: 31.4619, lng: 74.3621 },
    { name: "DHA Phase 6", nameUr: "ڈی ایچ ا۔ فیز 6", slug: "lahore-dha-6", lat: 31.4512, lng: 74.3543 },
    { name: "DHA Phase 7", nameUr: "ڈی ایچ ا۔ فیز 7", slug: "lahore-dha-7", lat: 31.4423, lng: 74.3467 },
    { name: "DHA Phase 8", nameUr: "ڈی ایچ ا۔ فیز 8", slug: "lahore-dha-8", lat: 31.4334, lng: 74.3389 },
    { name: "Bahria Town", nameUr: "بحریہ ٹاؤن", slug: "lahore-bahria-town", lat: 31.3627, lng: 74.1754 },
    { name: "Gulberg", nameUr: "گلبرگ", slug: "lahore-gulberg", lat: 31.5091, lng: 74.342 },
    { name: "Johar Town", nameUr: "جوہر ٹاؤن", slug: "lahore-johar-town", lat: 31.4692, lng: 74.2738 },
    { name: "Model Town", nameUr: "ماڈل ٹاؤن", slug: "lahore-model-town", lat: 31.4851, lng: 74.3148 },
    { name: "Cantt", nameUr: "کینٹ", slug: "lahore-cantt", lat: 31.5204, lng: 74.3587 },
    { name: "Iqbal Town", nameUr: "اقبال ٹاؤن", slug: "lahore-iqbal-town", lat: 31.4913, lng: 74.2958 },
    { name: "Faisal Town", nameUr: "فیصل ٹاؤن", slug: "lahore-faisal-town", lat: 31.5024, lng: 74.2847 },
    { name: "Wapda Town", nameUr: "واپڈا ٹاؤن", slug: "lahore-wapda-town", lat: 31.4571, lng: 74.2614 },
    { name: "Valencia", nameUr: "ویلنشیا", slug: "lahore-valencia", lat: 31.5312, lng: 74.3124 },
  ];

  const createdRegions: Record<string, string> = {};

  for (const region of lahoreRegions) {
    const r = await prisma.region.upsert({
      where: { slug: region.slug },
      update: {},
      create: { ...region, city: "Lahore", country: "PK" },
    });
    createdRegions[region.slug] = r.id;
  }
  console.log(`Created ${lahoreRegions.length} regions`);

  // Admin user
  const admin = await prisma.user.upsert({
    where: { phone: "+92-300-0000000" },
    update: {},
    create: {
      phone: "+92-300-0000000",
      name: "Xplosale Admin",
      role: "ADMIN",
      isPhoneVerified: true,
      verificationStatus: "VERIFIED",
      defaultRegionId: createdRegions["lahore-gulberg"],
    },
  });
  console.log(`Admin user: ${admin.id}`);

  // Verified seller
  const sellerUser = await prisma.user.upsert({
    where: { phone: "+92-301-1111111" },
    update: {},
    create: {
      phone: "+92-301-1111111",
      name: "Ahmed Raza",
      role: "USER",
      isPhoneVerified: true,
      verificationStatus: "VERIFIED",
      defaultRegionId: createdRegions["lahore-dha-5"],
    },
  });

  const sellerProfile = await prisma.sellerProfile.upsert({
    where: { userId: sellerUser.id },
    update: {},
    create: {
      userId: sellerUser.id,
      agentTier: "PRO",
      bio: "Experienced real estate agent in DHA Lahore",
    },
  });

  const listingData = [
    {
      category: "real_estate",
      title: "5 Marla House in DHA Phase 5",
      description: "Beautiful 5 marla house with 3 beds, 2 baths, modern kitchen, covered parking.",
      price: 25000000,
      propertyType: "HOUSE" as const,
      beds: 3,
      baths: 2,
      areaValue: 5,
      areaUnit: "Marla",
      regionSlug: "lahore-dha-5",
      lat: 31.4619,
      lng: 74.3621,
    },
    {
      category: "real_estate",
      title: "10 Marla Corner Plot — Bahria Town",
      description: "Prime corner plot, possession clear, all utilities available.",
      price: 18000000,
      propertyType: "PLOT" as const,
      areaValue: 10,
      areaUnit: "Marla",
      regionSlug: "lahore-bahria-town",
      lat: 31.3627,
      lng: 74.1754,
    },
    {
      category: "real_estate",
      title: "2 Bed Apartment — Gulberg",
      description: "Fully furnished apartment on 3rd floor with elevator, 24/7 security.",
      price: 12500000,
      propertyType: "APARTMENT" as const,
      beds: 2,
      baths: 2,
      areaValue: 1000,
      areaUnit: "sqft",
      regionSlug: "lahore-gulberg",
      lat: 31.5091,
      lng: 74.342,
    },
    {
      category: "real_estate",
      title: "Commercial Shop — Model Town",
      description: "Ground floor commercial shop, ideal for retail, high foot traffic.",
      price: 9000000,
      propertyType: "COMMERCIAL" as const,
      areaValue: 200,
      areaUnit: "sqft",
      regionSlug: "lahore-model-town",
      lat: 31.4851,
      lng: 74.3148,
    },
  ];

  const existingListingCount = await prisma.listing.count({ where: { sellerProfileId: sellerProfile.id } });
  if (existingListingCount === 0) {
    for (const l of listingData) {
      await prisma.listing.create({
        data: {
          sellerProfileId: sellerProfile.id,
          category: l.category,
          title: l.title,
          description: l.description,
          price: l.price,
          currency: "PKR",
          regionId: createdRegions[l.regionSlug],
          lat: l.lat,
          lng: l.lng,
          status: "ACTIVE",
          propertyType: l.propertyType,
          beds: (l as { beds?: number }).beds,
          baths: (l as { baths?: number }).baths,
          areaValue: l.areaValue,
          areaUnit: l.areaUnit,
          fbrValuationMin: l.price * 0.85,
          fbrValuationMax: l.price * 1.15,
          expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        },
      });
    }
    console.log(`Created 4 listings`);
  } else {
    console.log(`Skipped listings — already seeded`);
  }

  // Verified employer + company + job postings
  const employerUser = await prisma.user.upsert({
    where: { phone: "+92-302-2222222" },
    update: {},
    create: {
      phone: "+92-302-2222222",
      name: "Sara Khan",
      role: "EMPLOYER",
      isPhoneVerified: true,
      verificationStatus: "VERIFIED",
      defaultRegionId: createdRegions["lahore-cantt"],
    },
  });

  let company = await prisma.company.findFirst({ where: { ownerId: employerUser.id } });
  if (!company) {
    company = await prisma.company.create({
      data: {
        ownerId: employerUser.id,
        name: "TechPakistan Pvt. Ltd.",
        industry: "Technology",
        size: "50-200",
        websiteUrl: "https://techpakistan.example",
        regionId: createdRegions["lahore-cantt"],
        verifiedEmployer: true,
      },
    });
  }

  await prisma.employerProfile.upsert({
    where: { userId: employerUser.id },
    update: {},
    create: {
      userId: employerUser.id,
      companyId: company.id,
      roleAtCompany: "HR Manager",
    },
  });

  const existingJobCount = await prisma.jobPosting.count({ where: { companyId: company.id } });
  if (existingJobCount === 0) {
    await prisma.jobPosting.createMany({
      data: [
        {
          companyId: company.id,
          postedByUserId: employerUser.id,
          title: "Senior Full-Stack Engineer",
          description: "We are looking for a senior engineer with 5+ years of experience in Node.js and React.",
          regionId: createdRegions["lahore-cantt"],
          remoteType: "HYBRID",
          salaryMin: 200000,
          salaryMax: 350000,
          currency: "PKR",
          status: "ACTIVE",
          expiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
        },
        {
          companyId: company.id,
          postedByUserId: employerUser.id,
          title: "UI/UX Designer",
          description: "Creative designer to lead product design. Figma expert, portfolio required.",
          regionId: createdRegions["lahore-cantt"],
          remoteType: "ONSITE",
          salaryMin: 120000,
          salaryMax: 200000,
          currency: "PKR",
          status: "ACTIVE",
          expiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
        },
      ],
    });
  }
  console.log(`Created employer + company + 2 job postings`);

  // ── Plans ──
  await prisma.plan.upsert({
    where: { key: "FREE" },
    update: { maxProducts: 2 },
    create: {
      key: "FREE",
      name: "Free",
      priceMonthly: 0,
      currency: "PKR",
      maxShops: 1,
      maxProducts: 2,
      maxImagesPerProduct: 2,
      featuredPlacement: false,
      analytics: false,
      customBanner: false,
    },
  });

  await prisma.plan.upsert({
    where: { key: "PREMIUM" },
    update: {},
    create: {
      key: "PREMIUM",
      name: "Premium",
      priceMonthly: 1500,
      currency: "PKR",
      maxShops: 5,
      maxProducts: 30,
      maxImagesPerProduct: 5,
      featuredPlacement: true,
      analytics: true,
      customBanner: true,
    },
  });

  await prisma.plan.upsert({
    where: { key: "PROMOTION" },
    update: {},
    create: {
      key: "PROMOTION",
      name: "Promotion",
      priceMonthly: 2500,
      currency: "PKR",
      maxShops: 5,
      maxProducts: 50,
      maxImagesPerProduct: 8,
      featuredPlacement: true,
      analytics: true,
      customBanner: true,
    },
  });

  console.log("Seeded FREE + PREMIUM + PROMOTION plans");

  await seedDemoAdminSignIn(admin.id);
  await seedDemoExtras(prisma, createdRegions);

  console.log("Seed complete!");
}

/**
 * The demo admin signs in at /admin/login with a username and password (the
 * phone number is a placeholder, so no code could ever reach it). Only the
 * scrypt hash is stored. A new password is generated the first time, and again
 * only with SEED_RESET_ADMIN_PASSWORD=1; it is printed once, here.
 */
async function seedDemoAdminSignIn(adminId: string) {
  const current = await prisma.user.findUnique({
    where: { id: adminId },
    select: { username: true, passwordHash: true },
  });
  const reset = process.env.SEED_RESET_ADMIN_PASSWORD === "1";
  if (current?.passwordHash && current.username && !reset) {
    console.log(`Demo admin '${current.username}' already has a password (SEED_RESET_ADMIN_PASSWORD=1 to replace it)`);
    return;
  }
  const password = randomBytes(18).toString("base64url"); // 24 characters
  await prisma.user.update({
    where: { id: adminId },
    data: {
      username: DEMO_ADMIN_USERNAME,
      passwordHash: hashPassword(password),
      isSuperAdmin: true,
      hasVerifiedBadge: true,
      // A new password also needs a fresh authenticator enrolment.
      totpSecretEnc: null,
      totpEnabledAt: null,
      totpLastCounter: null,
      tokenVersion: { increment: 1 },
    },
  });
  console.log("");
  console.log("  Demo admin sign-in — shown once, store it now and change it after testing:");
  console.log(`    URL:      /admin/login`);
  console.log(`    Username: ${DEMO_ADMIN_USERNAME}`);
  console.log(`    Password: ${password}`);
  console.log("");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
