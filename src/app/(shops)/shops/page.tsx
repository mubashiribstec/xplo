import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession, getUserId } from "@/core/auth/session";
import ShopCard from "@/components/shared/shops/ShopCard";
import ShopsFilterBar from "@/components/shared/shops/ShopsFilterBar";
import CategorySidebar from "@/components/shared/shops/CategorySidebar";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shops");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/shops" },
    openGraph: { title: t("metaTitle"), description: t("metaDescription"), type: "website" },
  };
}

const PAGE_SIZE = 20;

interface PageProps {
  searchParams: Promise<Record<string, string>>;
}

export default async function ShopsDirectoryPage({ searchParams }: PageProps) {
  const [sp, session, t] = await Promise.all([searchParams, getSession(), getTranslations("shops")]);
  const q = sp.q?.trim() ?? "";
  const category = sp.category ?? "";
  const country = sp.country ?? "";
  const city = sp.city ?? "";
  const regionId = sp.regionId ?? "";
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);

  const regionFilter = regionId
    ? { regionId }
    : city && country
      ? { region: { city, country } }
      : country
        ? { region: { country } }
        : {};

  const where = {
    status: "ACTIVE" as const,
    ...(category ? { category } : {}),
    ...regionFilter,
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { description: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const userId = session ? getUserId(session) : null;

  const [categoryCountsRaw, shops, total, favourites] = await Promise.all([
    // Category counts for the sidebar nav
    prisma.shop.groupBy({
      by: ["category"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
    }),
    prisma.shop.findMany({
      where,
      include: {
        region: { select: { name: true, city: true, country: true } },
        images: { where: { kind: "STOREFRONT_BOARD" }, take: 1 },
        subscription: { select: { planKey: true, status: true } },
        _count: { select: { products: { where: { isHidden: false } } } },
      },
      orderBy: [
        { subscription: { planKey: "desc" } }, // PROMOTION → PREMIUM → FREE (alpha desc)
        { featured: "desc" },
        { createdAt: "desc" },
      ],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    prisma.shop.count({ where }),
    userId
      ? prisma.shopFavourite.findMany({ where: { userId }, select: { shopId: true } })
      : Promise.resolve([]),
  ]);

  const categoryCounts: Record<string, number> = Object.fromEntries(
    categoryCountsRaw.map((g) => [g.category, g._count._all])
  );
  const favouriteIds = new Set(favourites.map((f) => f.shopId));
  const filtered = !!(q || category || country || city || regionId);

  const pages = Math.ceil(total / PAGE_SIZE) || 1;

  function buildPageUrl(targetPage: number) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (category) p.set("category", category);
    if (country) p.set("country", country);
    if (city) p.set("city", city);
    if (regionId) p.set("regionId", regionId);
    if (targetPage > 1) p.set("page", String(targetPage));
    const qs = p.toString();
    return `/shops${qs ? `?${qs}` : ""}`;
  }

  return (
    <main style={{ minHeight: "100vh", padding: "clamp(24px,4vw,48px) clamp(16px,4vw,32px)" }}>
      <div className="shop-layout" style={{ maxWidth: 1280, margin: "0 auto", display: "flex", gap: 24, alignItems: "flex-start" }}>

        <CategorySidebar counts={categoryCounts} />

        <div style={{ flex: 1, minWidth: 0 }}>

          {/* Hero */}
          <div className="reveal glass aurora" style={{
            borderRadius: 20,
            overflow: "hidden",
            padding: "clamp(20px,4vw,32px) clamp(20px,4vw,32px)",
            marginBottom: 20,
            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18, flexWrap: "wrap",
          }}>
            <div>
              <p style={{ fontSize: 12, fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--ink-faint)", margin: "0 0 6px" }}>
                {t("eyebrow")}
              </p>
              <h1 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: "clamp(22px,3.2vw,32px)", color: "var(--ink)", margin: "0 0 6px", lineHeight: 1.1 }}>
                {t("title")}
              </h1>
              <p style={{ fontSize: 15, color: "var(--ink-faint)", margin: 0, fontFamily: "var(--body)" }}>
                {filtered ? t("countMatch", { count: total }) : t("count", { count: total })} · {t("payNote")}
              </p>
            </div>
            <Link
              href={session ? "/shops/manage/new" : "/login?callbackUrl=/shops/manage/new"}
              style={{
                padding: "11px 22px", background: "var(--clay)", color: "var(--on-accent)",
                borderRadius: 11, fontSize: 14, fontWeight: 700, textDecoration: "none",
                fontFamily: "var(--body)", whiteSpace: "nowrap", flexShrink: 0,
              }}
            >
              {t("listShop")}
            </Link>
          </div>

          {/* Filters */}
          <div style={{ marginBottom: 24 }}>
            <ShopsFilterBar key={`${q}|${category}|${country}|${city}|${regionId}`} initialParams={{ q, category, country, city, regionId }} />
          </div>

          {/* Grid */}
          {shops.length === 0 ? (
            <div style={{
              background: "var(--white)", border: "1.5px dashed var(--line)", borderRadius: 18,
              padding: "56px 32px", textAlign: "center", fontFamily: "var(--body)",
            }}>
              <p style={{ fontSize: 16, color: "var(--ink-soft)", marginBottom: 6 }}>{t("emptyTitle")}</p>
              <p style={{ fontSize: 14, color: "var(--ink-faint)" }}>{t("emptyBody")}</p>
            </div>
          ) : (
            <div className="stagger" style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
              gap: 16,
              marginBottom: 36,
            }}>
              {shops.map((shop) => (
                <ShopCard
                  key={shop.id}
                  shop={shop}
                  shopId={shop.id}
                  isFavourite={favouriteIds.has(shop.id)}
                  isAuthenticated={!!session}
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {pages > 1 && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontFamily: "var(--body)" }}>
              {page > 1 && (
                <Link href={buildPageUrl(page - 1)} style={pageLinkStyle}>{t("previous")}</Link>
              )}
              <span style={{ fontSize: 13, color: "var(--ink-faint)" }}>
                {t("page", { current: page, total: pages })}
              </span>
              {page < pages && (
                <Link href={buildPageUrl(page + 1)} style={pageLinkStyle}>{t("next")}</Link>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

const pageLinkStyle: React.CSSProperties = {
  padding: "8px 16px",
  border: "1px solid var(--line)",
  borderRadius: 8,
  fontSize: 13,
  fontWeight: 500,
  color: "var(--ink-soft)",
  textDecoration: "none",
  fontFamily: "var(--body)",
};
