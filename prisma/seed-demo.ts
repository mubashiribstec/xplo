/**
 * Demo content beyond the original seed: more sellers and listings across the
 * marketplace categories, a second employer with jobs, three shops with
 * products, a demo buyer and one conversation.
 *
 * Every row has a fixed id starting with "demo-" or belongs to an account in
 * DEMO_PHONES, so re-running is safe (upserts) and `pnpm db:wipe-demo`
 * removes exactly this. Prices are in PKR. Images are left empty: listing and
 * shop images are storage keys, not web URLs, so demo pictures would have to
 * be uploaded to the storage bucket first.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { PK_CITY_REGIONS } from "./demo-data";

const DAY = 24 * 60 * 60 * 1000;

type RegionMap = Record<string, string>;

async function upsertUser(
  prisma: PrismaClient,
  phone: string,
  data: Omit<Prisma.UserCreateInput, "phone">,
) {
  return prisma.user.upsert({ where: { phone }, update: {}, create: { phone, ...data } });
}

export async function seedDemoExtras(prisma: PrismaClient, lahore: RegionMap): Promise<void> {
  // ── Regions this demo uses (reference data, upserted so the seed stands alone)
  const region: RegionMap = { ...lahore };
  for (const r of PK_CITY_REGIONS) {
    const row = await prisma.region.upsert({
      where: { slug: r.slug },
      update: {},
      create: { ...r, country: "PK" },
    });
    region[r.slug] = row.id;
  }
  const remote = await prisma.region.upsert({
    where: { slug: "remote-worldwide" },
    update: {},
    create: {
      id: "remote-worldwide-xps01",
      name: "Remote / Worldwide",
      nameUr: "ریموٹ / عالمی",
      slug: "remote-worldwide",
      city: "Remote",
      country: "REMOTE",
    },
  });
  region["remote-worldwide"] = remote.id;

  // ── People ──────────────────────────────────────────────────────────────────
  const verified = { isPhoneVerified: true, verificationStatus: "VERIFIED" as const, hasVerifiedBadge: true };

  const buyer = await upsertUser(prisma, "+92-303-3333333", {
    name: "Hina Malik",
    role: "USER",
    ...verified,
    defaultRegion: { connect: { id: region["lahore-model-town"] } },
  });
  const bilal = await upsertUser(prisma, "+92-304-4444444", {
    name: "Bilal Ahmed",
    role: "USER",
    ...verified,
    defaultRegion: { connect: { id: region["lahore-johar-town"] } },
  });
  const usman = await upsertUser(prisma, "+92-305-5555555", {
    name: "Usman Tariq",
    role: "USER",
    ...verified,
    canCreateShop: true,
    hasShopkeeperBadge: true,
    defaultRegion: { connect: { id: region["lahore-gulberg"] } },
  });
  const ayesha = await upsertUser(prisma, "+92-306-6666666", {
    name: "Ayesha Siddiqui",
    role: "USER",
    ...verified,
    canCreateShop: true,
    hasShopkeeperBadge: true,
    defaultRegion: { connect: { id: region["karachi"] } },
  });
  const hamid = await upsertUser(prisma, "+92-307-7777777", {
    name: "Hamid Ali",
    role: "USER",
    ...verified,
    canCreateShop: true,
    hasShopkeeperBadge: true,
    defaultRegion: { connect: { id: region["lahore-bahria-town"] } },
  });
  const farah = await upsertUser(prisma, "+92-308-8888888", {
    name: "Farah Qureshi",
    role: "PARTNER",
    isPartner: true,
    partnerType: "BUSINESS",
    ...verified,
    defaultRegion: { connect: { id: region["lahore-johar-town"] } },
  });

  const sellerProfile = async (userId: string, bio: string) =>
    (
      await prisma.sellerProfile.upsert({
        where: { userId },
        update: {},
        create: { userId, bio },
      })
    ).id;

  const sellers = {
    bilal: await sellerProfile(bilal.id, "Selling my own things — cars, bikes and furniture. Lahore."),
    usman: await sellerProfile(usman.id, "Phones, laptops and repairs. Shop in Hafeez Centre, Gulberg."),
    ayesha: await sellerProfile(ayesha.id, "Bridal and formal wear, Karachi."),
    hamid: await sellerProfile(hamid.id, "Furniture showroom in Bahria Town. Home services too."),
  };

  // ── Listings ────────────────────────────────────────────────────────────────
  type DemoListing = {
    id: string;
    seller: keyof typeof sellers;
    category: string;
    title: string;
    description: string;
    price: number;
    region: string;
    condition?: "NEW" | "USED" | "REFURBISHED";
    sellerType?: "PRIVATE" | "BUSINESS";
    negotiable?: boolean;
    deliveryAvailable?: boolean;
    featured?: boolean;
  };

  const listings: DemoListing[] = [
    {
      id: "demo-listing-civic-2019",
      seller: "bilal",
      category: "Vehicles",
      title: "Honda Civic Oriel 1.8 2019 — Lahore registered",
      description:
        "Second owner, 62,000 km, done all services at Honda Fortress. Two pieces touched up, rest genuine. Token tax paid till 2026. Serious buyers can come for a test drive in Johar Town.",
      price: 5450000,
      region: "lahore-johar-town",
      condition: "USED",
      featured: true,
    },
    {
      id: "demo-listing-alto-2022",
      seller: "bilal",
      category: "Vehicles",
      title: "Suzuki Alto VXR 2022, first owner",
      description: "Bumper-to-bumper original, 28,000 km, AC chilled. Selling because I am moving abroad. Price slightly negotiable.",
      price: 2650000,
      region: "lahore-iqbal-town",
      condition: "USED",
    },
    {
      id: "demo-listing-cd70-2023",
      seller: "bilal",
      category: "Vehicles",
      title: "Honda CD 70 2023 — 6,000 km",
      description: "Lahore number, complete file, new tyres. Used only for office.",
      price: 155000,
      region: "lahore-wapda-town",
      condition: "USED",
    },
    {
      id: "demo-listing-iphone-13",
      seller: "usman",
      category: "Mobiles",
      title: "iPhone 13 128GB — PTA approved, 89% battery",
      description: "Midnight colour, no scratches, Face ID working. Box and cable included. 7-day checking warranty from our shop.",
      price: 145000,
      region: "lahore-gulberg",
      condition: "USED",
      sellerType: "BUSINESS",
    },
    {
      id: "demo-listing-galaxy-a54",
      seller: "usman",
      category: "Mobiles",
      title: "Samsung Galaxy A54 8/256 with box and charger",
      description: "10/10 condition, official PTA. Comes with original box, charger and a new back cover.",
      price: 82000,
      region: "lahore-model-town",
      condition: "USED",
      sellerType: "BUSINESS",
    },
    {
      id: "demo-listing-dell-7420",
      seller: "usman",
      category: "Electronics",
      title: "Dell Latitude 7420 — Core i7 11th gen, 16GB, 512GB SSD",
      description: "Imported refurbished, 14-inch full HD touch screen, backlit keyboard, battery timing 5–6 hours.",
      price: 135000,
      region: "lahore-faisal-town",
      condition: "REFURBISHED",
      sellerType: "BUSINESS",
      deliveryAvailable: true,
    },
    {
      id: "demo-listing-dining-table",
      seller: "bilal",
      category: "Home & Living",
      title: "6-seater dining table, sheesham wood",
      description: "Solid sheesham with six chairs, glass top. Some marks on the chairs, table is perfect. Pick-up from Valencia.",
      price: 65000,
      region: "lahore-valencia",
      condition: "USED",
    },
    {
      id: "demo-listing-haier-ac",
      seller: "hamid",
      category: "Appliances",
      title: "Haier 1.5 ton DC inverter AC — used one season",
      description: "Heat and cool, cooling is excellent, with remote and outdoor stand. Installation can be arranged at extra cost.",
      price: 118000,
      region: "islamabad",
      condition: "USED",
    },
    {
      id: "demo-listing-bridal-lehenga",
      seller: "ayesha",
      category: "Fashion",
      title: "Bridal lehenga, red and gold — worn once",
      description: "Heavy hand work with dupatta, size medium. Dry cleaned and ready. Pictures on request.",
      price: 95000,
      region: "karachi",
      condition: "USED",
    },
    {
      id: "demo-listing-ps5",
      seller: "bilal",
      category: "Gaming",
      title: "PlayStation 5 disc edition + 2 controllers",
      description: "UK model, never opened or repaired. Two DualSense controllers and FIFA 24 disc included.",
      price: 138000,
      region: "faisalabad",
      condition: "USED",
    },
    {
      id: "demo-listing-phone-repair",
      seller: "usman",
      category: "Other",
      title: "Mobile phone repair — screen, battery and charging port",
      description: "Same-day repair for most iPhone and Samsung models. Price depends on the model; ask with your phone model for an exact quote.",
      price: 2500,
      region: "lahore-gulberg",
      sellerType: "BUSINESS",
    },
    {
      id: "demo-listing-furniture-polish",
      seller: "hamid",
      category: "Other",
      title: "Furniture polish and repair at your home",
      description: "Lacquer and melamine polish, sofa repair and re-upholstery. Rawalpindi and Islamabad. Starting price for one item.",
      price: 8000,
      region: "rawalpindi",
      sellerType: "BUSINESS",
    },
  ];

  for (const l of listings) {
    const data = {
      sellerProfileId: sellers[l.seller],
      category: l.category,
      title: l.title,
      description: l.description,
      price: l.price,
      currency: "PKR",
      regionId: region[l.region],
      status: "ACTIVE" as const,
      condition: l.condition,
      sellerType: l.sellerType ?? "PRIVATE",
      negotiable: l.negotiable ?? true,
      deliveryAvailable: l.deliveryAvailable ?? false,
      featured: l.featured ?? false,
      expiresAt: new Date(Date.now() + 90 * DAY),
    };
    await prisma.listing.upsert({ where: { id: l.id }, update: {}, create: { id: l.id, ...data } });
  }
  console.log(`Demo listings: ${listings.length}`);

  // ── Jobs ────────────────────────────────────────────────────────────────────
  const techPakistan = await prisma.company.findFirst({
    where: { owner: { phone: "+92-302-2222222" } },
    select: { id: true, ownerId: true },
  });

  const lahoreFoods = await prisma.company.upsert({
    where: { id: "demo-company-lahore-foods" },
    update: {},
    create: {
      id: "demo-company-lahore-foods",
      ownerId: farah.id,
      name: "Lahore Foods Pvt. Ltd.",
      industry: "Food & Beverage",
      size: "200-500",
      regionId: region["lahore-johar-town"],
      verifiedEmployer: true,
    },
  });
  await prisma.employerProfile.upsert({
    where: { userId: farah.id },
    update: {},
    create: { userId: farah.id, companyId: lahoreFoods.id, roleAtCompany: "Head of People" },
  });

  type DemoJob = Omit<Prisma.JobPostingUncheckedCreateInput, "status" | "expiresAt" | "currency"> & { id: string };
  const jobs: DemoJob[] = [
    {
      id: "demo-job-lahore-foods-sales-karachi",
      companyId: lahoreFoods.id,
      postedByUserId: farah.id,
      title: "Sales Executive — Karachi",
      description:
        "Visit retailers and distributors in Karachi, take orders and grow our snack range in your area. Own motorbike and a valid licence required. Fuel allowance plus monthly commission.",
      regionId: region["karachi"],
      remoteType: "ONSITE",
      employmentType: "FULL_TIME",
      experienceLevel: "ENTRY",
      salaryMin: 70000,
      salaryMax: 100000,
    },
    {
      id: "demo-job-lahore-foods-support",
      companyId: lahoreFoods.id,
      postedByUserId: farah.id,
      title: "Customer Support Officer (Urdu and English)",
      description:
        "Answer customer calls and WhatsApp messages, log complaints and follow them up with the delivery team. Morning shift, Johar Town office.",
      regionId: region["lahore-johar-town"],
      remoteType: "ONSITE",
      employmentType: "FULL_TIME",
      experienceLevel: "ENTRY",
      salaryMin: 55000,
      salaryMax: 75000,
    },
  ];
  if (techPakistan) {
    jobs.push(
      {
        id: "demo-job-techpakistan-qa-remote",
        companyId: techPakistan.id,
        postedByUserId: techPakistan.ownerId,
        title: "QA Engineer (Remote)",
        description:
          "Test our web and mobile apps, write clear bug reports and build automated tests with Playwright. Two years of QA experience. Fully remote within Pakistan.",
        regionId: region["remote-worldwide"],
        remoteType: "REMOTE",
        employmentType: "FULL_TIME",
        experienceLevel: "MID",
        salaryMin: 150000,
        salaryMax: 220000,
      },
      {
        id: "demo-job-techpakistan-data-analyst",
        companyId: techPakistan.id,
        postedByUserId: techPakistan.ownerId,
        title: "Data Analyst",
        description:
          "Build reports in SQL and Power BI for our sales and operations teams. Three days in the Gulberg office, two from home.",
        regionId: region["lahore-gulberg"],
        remoteType: "HYBRID",
        employmentType: "FULL_TIME",
        experienceLevel: "MID",
        salaryMin: 130000,
        salaryMax: 190000,
      },
    );
  }
  for (const j of jobs) {
    await prisma.jobPosting.upsert({
      where: { id: j.id },
      update: {},
      create: { ...j, currency: "PKR", status: "ACTIVE", expiresAt: new Date(Date.now() + 60 * DAY) },
    });
  }
  console.log(`Demo jobs: ${jobs.length}`);

  // ── Shops ───────────────────────────────────────────────────────────────────
  type DemoShop = {
    id: string;
    ownerUserId: string;
    name: string;
    slug: string;
    category: string;
    type: string;
    description: string;
    addressLine: string;
    region: string;
    verifiedShop: boolean;
    acceptsDelivery: boolean;
    products: Array<{ name: string; description: string; priceMin: number; priceMax?: number }>;
  };

  const shops: DemoShop[] = [
    {
      id: "demo-shop-usman-mobiles",
      ownerUserId: usman.id,
      name: "Usman Mobiles",
      slug: "usman-mobiles-gulberg",
      category: "mobile-phones-accessories",
      type: "Retail",
      description: "New and used phones, accessories and same-day repairs. PTA-approved sets only.",
      addressLine: "Shop 14, Hafeez Centre, Gulberg III, Lahore",
      region: "lahore-gulberg",
      verifiedShop: true,
      acceptsDelivery: true,
      products: [
        { name: "iPhone 15 128GB (PTA approved)", description: "New, sealed box, one-year official warranty.", priceMin: 289000 },
        { name: "Samsung Galaxy A35 8/128", description: "New, official warranty.", priceMin: 89999 },
        { name: "Anker 20W USB-C charger", description: "Original, works with iPhone and Android.", priceMin: 3200 },
        { name: "Tempered glass with fitting", description: "Price depends on the model.", priceMin: 500, priceMax: 1200 },
        { name: "Screen replacement", description: "Most iPhone and Samsung models, same day.", priceMin: 4000, priceMax: 25000 },
      ],
    },
    {
      id: "demo-shop-ayesha-boutique",
      ownerUserId: ayesha.id,
      name: "Ayesha Boutique",
      slug: "ayesha-boutique-karachi",
      category: "clothing-fashion",
      type: "Boutique",
      description: "Lawn, formal and bridal wear. Stitching available for every suit.",
      addressLine: "Shop 3, Zamzama Boulevard, DHA Phase 5, Karachi",
      region: "karachi",
      verifiedShop: true,
      acceptsDelivery: true,
      products: [
        { name: "Lawn 3-piece, unstitched", description: "Printed lawn shirt, dupatta and trouser.", priceMin: 4500 },
        { name: "Embroidered chiffon formal", description: "Ready to wear, sizes S to L.", priceMin: 18500 },
        { name: "Kids kurta shalwar", description: "Ages 2 to 10, cotton.", priceMin: 2200 },
        { name: "Custom stitching", description: "Simple to heavy designs, 7–10 days.", priceMin: 2500, priceMax: 4000 },
      ],
    },
    {
      id: "demo-shop-hamid-furniture",
      ownerUserId: hamid.id,
      name: "Hamid Furniture House",
      slug: "hamid-furniture-house",
      category: "furniture-home-decor",
      type: "Showroom",
      description: "Sofas, beds and dining sets made in our own workshop. Custom sizes on order.",
      addressLine: "Main Boulevard, Bahria Town, Lahore",
      region: "lahore-bahria-town",
      verifiedShop: false,
      acceptsDelivery: true,
      products: [
        { name: "3-seater sofa, velvet", description: "Choice of five colours.", priceMin: 85000 },
        { name: "King bed with two side tables", description: "Sheesham wood, without mattress.", priceMin: 145000 },
        { name: "Study table with drawer", description: "Engineered wood, 4 x 2 feet.", priceMin: 18000 },
        { name: "Dining set with 6 chairs", description: "Price depends on wood and finish.", priceMin: 120000, priceMax: 160000 },
      ],
    },
  ];

  for (const s of shops) {
    const { products, region: regionSlug, id, ...fields } = s;
    await prisma.shop.upsert({
      where: { id },
      update: {},
      create: { id, ...fields, regionId: region[regionSlug], countryCode: "PK", status: "ACTIVE", acceptsCash: true },
    });
    // FREE allows 2 products; the demo shops show the PREMIUM plan.
    await prisma.subscription.upsert({
      where: { shopId: id },
      update: {},
      create: {
        shopId: id,
        planKey: "PREMIUM",
        status: "ACTIVE",
        provider: "demo",
        startedAt: new Date(),
        currentPeriodEnd: new Date(Date.now() + 365 * DAY),
      },
    });
    for (const [i, p] of products.entries()) {
      const productId = `${id}-p${i + 1}`;
      await prisma.shopProduct.upsert({
        where: { id: productId },
        update: {},
        create: { id: productId, shopId: id, order: i, currency: "PKR", ...p },
      });
    }
  }
  console.log(`Demo shops: ${shops.length}`);

  // ── One conversation, so chat isn't empty for the demo buyer ────────────────
  const room = await prisma.chatRoom.upsert({
    where: { id: "demo-chat-civic" },
    update: {},
    create: {
      id: "demo-chat-civic",
      contextType: "LISTING",
      contextId: "demo-listing-civic-2019",
      participantAId: buyer.id,
      participantBId: bilal.id,
    },
  });
  const messages = [
    { id: "demo-msg-1", senderId: buyer.id, body: "Assalam o alaikum, is the Civic still available? Can I see it on Saturday?" },
    { id: "demo-msg-2", senderId: bilal.id, body: "Walaikum assalam, yes it is. Saturday after 11 am in Johar Town works." },
  ];
  for (const [i, m] of messages.entries()) {
    await prisma.message.upsert({
      where: { id: m.id },
      update: {},
      create: { ...m, roomId: room.id, createdAt: new Date(Date.now() - (messages.length - i) * 60 * 60 * 1000) },
    });
  }
  console.log("Demo buyer + 1 conversation");
}
