import type { Metadata } from "next";
import Link from "next/link";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getPublicUrl } from "@/core/adapters/storage";
import { searchClient } from "@/core/search/postgres";
import { encodeCursor } from "@/core/search/query";
import { getSession } from "@/core/auth/session";
import type { ListingHit } from "@/core/search/postgres";
import MarketplaceShell from "./_components/MarketplaceShell";
import { getTranslations } from "next-intl/server";
import { MARKETPLACE_CATEGORIES, toMarketplaceCategory } from "@/lib/marketplace-categories";

export const metadata: Metadata = {
  title: "Marketplace — Xplosale",
  description:
    "Browse listings across Pakistan, filter by city, price and category, and message the seller directly.",
  openGraph: {
    title: "Marketplace — Xplosale",
    description: "Listings across Pakistan. Filter by city, price and category, and message the seller directly.",
    type: "website",
  },
  alternates: { canonical: "/m" },
};

interface SearchParams {
  q?: string;
  category?: string;
  region?: string;
  propertyType?: string;
  minPrice?: string;
  maxPrice?: string;
  beds?: string;
  condition?: string;
  verified?: string;
  sort?: string;
  page?: string;
}

interface PageProps {
  searchParams: Promise<SearchParams>;
}

const PAGE_SIZE = 24;

const CATEGORIES = ["All", ...MARKETPLACE_CATEGORIES];

export default async function MarketplacePage({ searchParams }: PageProps) {
  const [sp, session, t, regions] = await Promise.all([
    searchParams,
    getSession(),
    getTranslations("marketplace"),
    prisma.region.findMany({ select: { id: true, slug: true, name: true, city: true }, orderBy: [{ city: "asc" }, { name: "asc" }] }),
  ]);
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);

  // Map URL sort param to search engine sort values
  const urlSort = sp.sort ?? "recent";
  const searchSort =
    urlSort === "price_asc" ? "price_asc" :
    urlSort === "price_desc" ? "price_desc" :
    "newest"; // "recent" → "newest"

  const regionId = sp.region ? regions.find((r) => r.slug === sp.region)?.id : undefined;
  // Accept legacy slugs from old links (?category=cars) as well as labels.
  const category = sp.category && sp.category !== "All" ? toMarketplaceCategory(sp.category) ?? sp.category : undefined;

  const filters: Record<string, unknown> = {};
  if (regionId) filters.regionId = regionId;
  if (category) filters.category = category;
  if (sp.propertyType) filters.propertyType = sp.propertyType;
  if (sp.minPrice) filters.priceMin = Number(sp.minPrice);
  if (sp.maxPrice) filters.priceMax = Number(sp.maxPrice);
  if (sp.beds) filters.beds = parseInt(sp.beds, 10);
  if (sp.condition && sp.condition !== "all") filters.condition = sp.condition.toUpperCase();
  if (sp.verified === "1") filters.verified = true;

  const cursor = page > 1 ? encodeCursor((page - 1) * PAGE_SIZE) : undefined;

  // Fetch search results
  const result = await searchClient.search<ListingHit>({
    vertical: "marketplace",
    query: sp.q ?? "",
    filters,
    sort: searchSort,
    cursor,
    limit: PAGE_SIZE,
  });

  // Keep a separate count query for total pagination
  const countWhere: Record<string, unknown> = { status: "ACTIVE" };
  if (regionId) countWhere.regionId = regionId;
  if (category) countWhere.category = category;
  if (sp.q) countWhere.title = { contains: sp.q, mode: "insensitive" };
  if (sp.propertyType) countWhere.propertyType = sp.propertyType;
  if (sp.beds) countWhere.beds = { gte: parseInt(sp.beds, 10) };
  if (sp.condition && sp.condition !== "all") countWhere.condition = sp.condition.toUpperCase();
  if (sp.verified === "1") countWhere.sellerProfile = { user: { verificationStatus: "VERIFIED" } };
  if (sp.minPrice || sp.maxPrice) {
    const priceFilter: Record<string, unknown> = {};
    if (sp.minPrice) priceFilter.gte = Number(sp.minPrice);
    if (sp.maxPrice) priceFilter.lte = Number(sp.maxPrice);
    countWhere.price = priceFilter;
  }

  const q = sp.q?.trim() ?? "";
  const now = new Date();
  // Searching from the header lands here; say when jobs or shops match too.
  const [total, jobMatches, shopMatches] = await Promise.all([
    prisma.listing.count({ where: countWhere as Prisma.ListingWhereInput }),
    q.length >= 2
      ? prisma.jobPosting.count({
          where: {
            status: "ACTIVE",
            title: { contains: q, mode: "insensitive" },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        })
      : 0,
    q.length >= 2
      ? prisma.shop.count({ where: { status: "ACTIVE", name: { contains: q, mode: "insensitive" } } })
      : 0,
  ]);
  const pages = Math.ceil(total / PAGE_SIZE);

  // Map ListingHit to the shape MarketplaceShell / ListingCard expects
  const serialisedListings = result.hits.map((hit) => ({
    id: hit.id,
    title: hit.title,
    price: String(hit.price),
    currency: hit.currency,
    category: hit.category,
    propertyType: hit.propertyType ?? null,
    beds: hit.beds ?? null,
    createdAt: hit.createdAt instanceof Date ? hit.createdAt.toISOString() : String(hit.createdAt),
    region: { name: hit.regionName, city: hit.regionCity },
    images: hit.imageUrl
      ? [{ url: getPublicUrl(hit.imageUrl), width: hit.imageWidth ?? 0, height: hit.imageHeight ?? 0 }]
      : [],
    sellerProfile: { agentTier: hit.sellerAgentTier ?? "NONE" },
  }));

  const noFilters = !sp.q && !sp.category && !sp.region && page === 1;

  return (
    <>
      {noFilters && (
        <div style={{
          maxWidth: 1200, margin: "0 auto",
          padding: "16px clamp(16px,4vw,32px) 0",
        }}>
          <div className="glass" style={{
            borderRadius: 16, padding: "16px 20px",
            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap",
          }}>
            <p style={{ fontSize: 14, fontWeight: 600, color: "var(--ink)", margin: 0, fontFamily: "var(--body)" }}>
              {t("sellBanner")}
            </p>
            <Link
              href={session ? "/me/listings/new" : "/login?callbackUrl=/me/listings/new"}
              style={{
                padding: "9px 18px", background: "var(--clay)", color: "var(--on-accent)",
                borderRadius: 10, fontSize: 13, fontWeight: 700, textDecoration: "none",
                fontFamily: "var(--body)", whiteSpace: "nowrap", flexShrink: 0,
              }}
            >
              {t("sellCta")}
            </Link>
          </div>
        </div>
      )}
      {(jobMatches > 0 || shopMatches > 0) && (
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "12px clamp(16px,4vw,32px) 0" }}>
          <p data-testid="other-matches" style={{ margin: 0, fontSize: 14, color: "var(--ink-soft)", fontFamily: "var(--body)", display: "flex", gap: 14, flexWrap: "wrap" }}>
            {jobMatches > 0 && (
              <Link href={`/jobs?keyword=${encodeURIComponent(q)}`} style={{ color: "var(--clay-text)", fontWeight: 700 }}>
                {t("alsoJobs", { count: jobMatches, q })}
              </Link>
            )}
            {shopMatches > 0 && (
              <Link href={`/shops?q=${encodeURIComponent(q)}`} style={{ color: "var(--clay-text)", fontWeight: 700 }}>
                {t("alsoShops", { count: shopMatches, q })}
              </Link>
            )}
          </p>
        </div>
      )}
      <MarketplaceShell
        // Remount on every URL change so the search box and sidebar always
        // show what the URL says (e.g. empty after "Clear all").
        key={new URLSearchParams(sp as Record<string, string>).toString()}
        categories={CATEGORIES}
        regions={regions.map(({ slug, name, city }) => ({ slug, name, city }))}
        listings={serialisedListings}
        total={total}
        pages={pages}
        currentPage={page}
        currentSort={urlSort}
        searchParams={{ ...(sp as Record<string, string>), ...(category ? { category } : {}) }}
      />
    </>
  );
}
