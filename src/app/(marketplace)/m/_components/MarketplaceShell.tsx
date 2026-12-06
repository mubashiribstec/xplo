"use client";

import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Search, SlidersHorizontal, X } from "lucide-react";
import ListingCard from "@/components/shared/ListingCard";
import SaveSearchButton from "@/components/shared/SaveSearchButton";
import { MARKETPLACE_CATEGORIES } from "@/lib/marketplace-categories";

interface ListingItem {
  id: string;
  title: string;
  price: string;
  currency: string;
  category: string;
  propertyType?: string | null;
  areaValue?: number | null;
  areaUnit?: string | null;
  beds?: number | null;
  baths?: number | null;
  createdAt?: string;
  region: { name: string; city: string };
  images: { url: string; width: number; height: number }[];
  sellerProfile?: { agentTier: string; user?: { id: string; name: string | null } } | null;
}

export interface RegionOption {
  slug: string;
  name: string;
  city: string;
}

interface Props {
  categories: string[];
  regions: RegionOption[];
  listings: ListingItem[];
  total: number;
  pages: number;
  currentPage: number;
  currentSort: string;
  searchParams: Record<string, string>;
}

const SORT_OPTIONS = [
  { value: "recent", key: "sortRecent" },
  { value: "price_asc", key: "sortPriceAsc" },
  { value: "price_desc", key: "sortPriceDesc" },
] as const;

/** Every URL param the sidebar and search box control — cleared together by "Clear all". */
const FILTER_KEYS = ["q", "category", "region", "verified", "condition", "minPrice", "maxPrice"] as const;

function isKnownCategory(c: string): c is (typeof MARKETPLACE_CATEGORIES)[number] | "All" {
  return c === "All" || (MARKETPLACE_CATEGORIES as readonly string[]).includes(c);
}

/** Cities in order, each with its areas, for the location select. */
function groupByCity(regions: RegionOption[]) {
  const map = new Map<string, RegionOption[]>();
  for (const r of regions) {
    const list = map.get(r.city) ?? [];
    list.push(r);
    map.set(r.city, list);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

const sectionLabel: React.CSSProperties = {
  fontFamily: "var(--body)",
  fontSize: 11.5,
  fontWeight: 600,
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  color: "var(--ink-faint)",
  marginBottom: 8,
  display: "block",
};

const fieldStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  border: "1px solid var(--line)",
  borderRadius: 8,
  fontFamily: "var(--body)",
  fontSize: 13,
  background: "var(--paper-2)",
  color: "var(--ink)",
  minWidth: 0,
};

export default function MarketplaceShell({
  categories,
  regions,
  listings,
  total,
  pages,
  currentPage,
  currentSort,
  searchParams,
}: Props) {
  const t = useTranslations("marketplace");
  const router = useRouter();
  const pathname = usePathname();

  // Local sidebar state (drives URL params on apply/change). The page gives
  // this component a key from the URL, so it starts fresh after every
  // navigation — including "Clear all", which also empties the search box.
  const [verified, setVerified] = useState(searchParams.verified === "1");
  const [condition, setCondition] = useState(searchParams.condition ?? "all");
  const [minPrice, setMinPrice] = useState(searchParams.minPrice ?? "");
  const [maxPrice, setMaxPrice] = useState(searchParams.maxPrice ?? "");
  const [region, setRegion] = useState(searchParams.region ?? "");
  const [searchQ, setSearchQ] = useState(searchParams.q ?? "");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const activeCategory = searchParams.category ?? "All";
  const categoryLabel = (c: string) => (isKnownCategory(c) ? t(`categories.${c}`) : c);
  const regionBySlug = new Map(regions.map((r) => [r.slug, r]));
  const regionLabel = (slug: string) => {
    const r = regionBySlug.get(slug);
    if (!r) return slug;
    return r.name === r.city ? r.city : `${r.name}, ${r.city}`;
  };

  function buildParams(overrides: Record<string, string | undefined>) {
    const p = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== undefined && v !== "") {
        p.set(k, v);
      } else {
        p.delete(k);
      }
    }
    p.delete("page");
    return p.toString();
  }

  function hrefWith(overrides: Record<string, string | undefined>) {
    const qs = buildParams(overrides);
    return qs ? `${pathname}?${qs}` : pathname;
  }

  function navigate(overrides: Record<string, string | undefined>) {
    router.push(hrefWith(overrides));
  }

  function handleCategoryClick(cat: string) {
    navigate({ category: cat === "All" ? undefined : cat });
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    navigate({ q: searchQ.trim() || undefined });
  }

  function applyFilters() {
    navigate({
      verified: verified ? "1" : undefined,
      condition: condition !== "all" ? condition : undefined,
      minPrice: minPrice || undefined,
      maxPrice: maxPrice || undefined,
      region: region || undefined,
    });
    setMobileSidebarOpen(false);
  }

  const clearAllOverrides = Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined]));

  function clearAll() {
    setVerified(false);
    setCondition("all");
    setMinPrice("");
    setMaxPrice("");
    setRegion("");
    setSearchQ("");
    navigate(clearAllOverrides);
  }

  // Chips for what is applied now (from the URL, not unsaved sidebar edits).
  const chips: { key: string; label: string; remove: Record<string, undefined> }[] = [];
  if (searchParams.q) chips.push({ key: "q", label: t("chipSearch", { q: searchParams.q }), remove: { q: undefined } });
  if (searchParams.category && searchParams.category !== "All")
    chips.push({ key: "category", label: categoryLabel(searchParams.category), remove: { category: undefined } });
  if (searchParams.region) chips.push({ key: "region", label: regionLabel(searchParams.region), remove: { region: undefined } });
  if (searchParams.verified === "1") chips.push({ key: "verified", label: t("chipVerified"), remove: { verified: undefined } });
  if (searchParams.condition && searchParams.condition !== "all")
    chips.push({
      key: "condition",
      label: searchParams.condition === "new" ? t("conditionNew") : searchParams.condition === "used" ? t("conditionUsed") : searchParams.condition,
      remove: { condition: undefined },
    });
  if (searchParams.minPrice)
    chips.push({ key: "minPrice", label: t("chipMin", { n: Number(searchParams.minPrice).toLocaleString("en-PK") }), remove: { minPrice: undefined } });
  if (searchParams.maxPrice)
    chips.push({ key: "maxPrice", label: t("chipMax", { n: Number(searchParams.maxPrice).toLocaleString("en-PK") }), remove: { maxPrice: undefined } });

  const hasUnsavedOrActive = verified || condition !== "all" || !!minPrice || !!maxPrice || !!region || chips.length > 0;

  return (
    <main style={{ minHeight: "100vh" }}>
      {/* ── Header ── */}
      <div
        className="aurora"
        style={{
          borderBottom: "1px solid var(--glass-border)",
          padding: "clamp(28px, 5vw, 40px) clamp(16px, 4vw, 24px) 32px",
        }}
      >
        <div style={{ maxWidth: 1280, margin: "0 auto" }}>
          <p
            className="eyebrow"
            style={{ color: "var(--ink-faint)", marginBottom: 8 }}
          >
            {t("eyebrow")}
          </p>
          <h1
            style={{
              fontFamily: "var(--display)",
              fontWeight: 800,
              fontSize: "clamp(32px, 5vw, 52px)",
              color: "var(--ink)",
              margin: "0 0 10px",
              lineHeight: 1.1,
            }}
          >
            {t("title")}
          </h1>
          <p
            style={{
              fontFamily: "var(--body)",
              fontSize: 16,
              color: "var(--ink-faint)",
              margin: "0 0 24px",
            }}
          >
            {t("subtitle")}
          </p>

          {/* Search bar */}
          <form
            onSubmit={handleSearch}
            role="search"
            style={{
              display: "flex",
              gap: 0,
              maxWidth: 600,
              background: "var(--paper-2)",
              border: "1px solid var(--line)",
              borderRadius: 12,
              overflow: "hidden",
            }}
          >
            <span
              style={{
                display: "flex",
                alignItems: "center",
                paddingInlineStart: 14,
                color: "var(--ink-faint)",
              }}
            >
              <Search size={18} />
            </span>
            <input
              type="search"
              name="q"
              aria-label={t("searchLabel")}
              placeholder={t("searchPlaceholder")}
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              style={{
                flex: 1,
                border: "none",
                background: "transparent",
                padding: "12px 14px",
                fontFamily: "var(--body)",
                fontSize: 15,
                color: "var(--ink)",
                minWidth: 0,
              }}
            />
            <button
              type="submit"
              style={{
                background: "var(--ink)",
                color: "var(--white)",
                border: "none",
                padding: "0 20px",
                fontFamily: "var(--body)",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {t("searchButton")}
            </button>
          </form>
          <div style={{ marginTop: 12 }}>
            <SaveSearchButton
              vertical="marketplace"
              queryJson={searchParams}
              defaultName={searchParams.q ? searchParams.q : searchParams.category ? searchParams.category : t("saveSearchDefault")}
            />
          </div>
        </div>
      </div>

      {/* ── Category rail ── */}
      <div
        style={{
          borderBottom: "1px solid var(--line)",
          background: "var(--white)",
          overflowX: "auto",
          WebkitOverflowScrolling: "touch",
        }}
      >
        <div
          style={{
            maxWidth: 1280,
            margin: "0 auto",
            padding: "0 clamp(16px, 4vw, 24px)",
            display: "flex",
            gap: 8,
            paddingTop: 12,
            paddingBottom: 12,
            whiteSpace: "nowrap",
          }}
        >
          {categories.map((cat) => {
            const active = cat === activeCategory || (cat === "All" && !searchParams.category);
            return (
              <button
                type="button"
                key={cat}
                aria-pressed={active}
                onClick={() => handleCategoryClick(cat)}
                style={{
                  padding: "7px 16px",
                  borderRadius: 999,
                  border: active ? "1.5px solid var(--ink)" : "1.5px solid var(--line)",
                  background: active ? "var(--ink)" : "transparent",
                  color: active ? "var(--white)" : "var(--ink-soft)",
                  fontFamily: "var(--body)",
                  fontWeight: 600,
                  fontSize: 13.5,
                  cursor: "pointer",
                  transition: "all 0.15s",
                  flexShrink: 0,
                }}
              >
                {categoryLabel(cat)}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Body: sidebar + feed ── */}
      <div
        style={{
          maxWidth: 1280,
          margin: "0 auto",
          padding: "28px 24px",
          display: "grid",
          gridTemplateColumns: "256px 1fr",
          gap: 28,
          alignItems: "start",
        }}
        className="mp-body"
      >
        {/* ── Sidebar ── */}
        <aside
          id="mp-filters"
          aria-label={t("filters")}
          className={`mp-sidebar glass${mobileSidebarOpen ? " mp-sidebar-open" : ""}`}
          style={{
            borderRadius: 18,
            padding: "20px",
            position: "sticky",
            top: "calc(62px + 24px)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 18,
            }}
          >
            <span
              style={{
                fontFamily: "var(--display)",
                fontWeight: 800,
                fontSize: 16,
                color: "var(--ink)",
              }}
            >
              {t("filters")}
            </span>
            {hasUnsavedOrActive && (
              <button
                type="button"
                onClick={clearAll}
                style={{
                  fontSize: 12,
                  fontFamily: "var(--body)",
                  color: "var(--clay-text)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                {t("clearAll")}
              </button>
            )}
          </div>

          {/* Verified toggle */}
          <div style={{ marginBottom: 20 }}>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                cursor: "pointer",
              }}
            >
              <span
                style={{
                  fontFamily: "var(--body)",
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: "var(--ink-soft)",
                }}
              >
                {t("verifiedOnly")}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={verified}
                onClick={() => setVerified(!verified)}
                style={{
                  width: 40,
                  height: 22,
                  borderRadius: 999,
                  border: "none",
                  background: verified ? "var(--green)" : "var(--paper-3)",
                  position: "relative",
                  cursor: "pointer",
                  transition: "background 0.2s",
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 3,
                    insetInlineStart: verified ? 21 : 3,
                    width: 16,
                    height: 16,
                    borderRadius: "50%",
                    background: "var(--white)",
                    boxShadow: "0 1px 4px rgba(0,0,0,0.18)",
                    transition: "inset-inline-start 0.2s",
                  }}
                />
              </button>
            </label>
          </div>

          {/* Condition chips */}
          <div style={{ marginBottom: 20 }}>
            <p
              style={{
                fontFamily: "var(--body)",
                fontSize: 11.5,
                fontWeight: 600,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "var(--ink-faint)",
                marginBottom: 8,
              }}
            >
              {t("condition")}
            </p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {["all", "new", "used"].map((c) => (
                <button
                  type="button"
                  key={c}
                  aria-pressed={condition === c}
                  onClick={() => setCondition(c)}
                  style={{
                    padding: "5px 12px",
                    borderRadius: 999,
                    border: condition === c ? "1.5px solid var(--ink)" : "1.5px solid var(--line)",
                    background: condition === c ? "var(--ink)" : "transparent",
                    color: condition === c ? "var(--white)" : "var(--ink-soft)",
                    fontFamily: "var(--body)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    textTransform: "capitalize",
                    transition: "all 0.15s",
                  }}
                >
                  {c === "all" ? t("conditionAll") : c === "new" ? t("conditionNew") : t("conditionUsed")}
                </button>
              ))}
            </div>
          </div>

          {/* Location */}
          <div style={{ marginBottom: 20 }}>
            <label htmlFor="mp-region" style={sectionLabel}>
              {t("location")}
            </label>
            <select id="mp-region" value={region} onChange={(e) => setRegion(e.target.value)} style={fieldStyle}>
              <option value="">{t("anyLocation")}</option>
              {groupByCity(regions).map(([city, list]) =>
                list.length === 1 && list[0].name === city ? (
                  <option key={list[0].slug} value={list[0].slug}>{city}</option>
                ) : (
                  <optgroup key={city} label={city}>
                    {list.map((r) => (
                      <option key={r.slug} value={r.slug}>{r.name}</option>
                    ))}
                  </optgroup>
                ),
              )}
            </select>
          </div>

          {/* Price range */}
          <div style={{ marginBottom: 20 }}>
            <p
              style={{
                fontFamily: "var(--body)",
                fontSize: 11.5,
                fontWeight: 600,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "var(--ink-faint)",
                marginBottom: 8,
              }}
            >
              {t("priceRange")}
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                aria-label={t("minLabel")}
                placeholder={t("min")}
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontFamily: "var(--body)",
                  fontSize: 13,
                  background: "var(--paper-2)",
                  color: "var(--ink)",
                  outline: "none",
                  minWidth: 0,
                }}
              />
              <input
                type="number"
                inputMode="numeric"
                min={0}
                aria-label={t("maxLabel")}
                placeholder={t("max")}
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontFamily: "var(--body)",
                  fontSize: 13,
                  background: "var(--paper-2)",
                  color: "var(--ink)",
                  outline: "none",
                  minWidth: 0,
                }}
              />
            </div>
          </div>

          {/* Apply button */}
          <button
            type="button"
            onClick={applyFilters}
            style={{
              width: "100%",
              padding: "10px",
              background: "var(--ink)",
              color: "var(--white)",
              border: "none",
              borderRadius: 10,
              fontFamily: "var(--body)",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
              transition: "opacity 0.15s",
            }}
          >
            {t("apply")}
          </button>
        </aside>

        {/* ── Feed ── */}
        <section>
          {/* Top bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 18,
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  fontFamily: "var(--body)",
                  fontSize: 14,
                  color: "var(--ink-faint)",
                }}
              >
                {t("count", { count: total })}
              </span>
              {/* Mobile filter toggle — hidden on md+ */}
              <button
                type="button"
                className="mp-filter-toggle"
                aria-expanded={mobileSidebarOpen}
                aria-controls="mp-filters"
                onClick={() => setMobileSidebarOpen((v) => !v)}
                style={{
                  padding: "5px 12px",
                  borderRadius: 999,
                  border: mobileSidebarOpen ? "1.5px solid var(--ink)" : "1.5px solid var(--line)",
                  background: mobileSidebarOpen ? "var(--ink)" : "transparent",
                  color: mobileSidebarOpen ? "var(--white)" : "var(--ink-soft)",
                  fontFamily: "var(--body)",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                {mobileSidebarOpen ? <X size={13} /> : <SlidersHorizontal size={13} />}
                {mobileSidebarOpen ? t("hideFilters") : chips.length > 0 ? `${t("filters")} (${chips.length})` : t("filters")}
              </button>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {SORT_OPTIONS.map((opt) => (
                <Link
                  key={opt.value}
                  href={hrefWith({ sort: opt.value })}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 999,
                    border:
                      currentSort === opt.value
                        ? "1.5px solid var(--ink)"
                        : "1.5px solid var(--line)",
                    background: currentSort === opt.value ? "var(--ink)" : "transparent",
                    color: currentSort === opt.value ? "var(--white)" : "var(--ink-soft)",
                    fontFamily: "var(--body)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    textDecoration: "none",
                    transition: "all 0.15s",
                    whiteSpace: "nowrap",
                  }}
                >
                  {t(opt.key)}
                </Link>
              ))}
            </div>
          </div>

          {/* Active filters */}
          {chips.length > 0 && (
            <div
              role="group"
              aria-label={t("activeFilters")}
              data-testid="active-filters"
              style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 18 }}
            >
              {chips.map((c) => (
                <Link
                  key={c.key}
                  href={hrefWith(c.remove)}
                  aria-label={t("removeFilter", { label: c.label })}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "5px 10px 5px 12px",
                    borderRadius: 999,
                    border: "1.5px solid var(--line)",
                    background: "var(--white)",
                    color: "var(--ink)",
                    fontFamily: "var(--body)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    textDecoration: "none",
                    maxWidth: "100%",
                  }}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.label}</span>
                  <X size={13} aria-hidden="true" />
                </Link>
              ))}
              <button
                type="button"
                onClick={clearAll}
                style={{ background: "none", border: "none", color: "var(--clay-text)", fontFamily: "var(--body)", fontSize: 12.5, fontWeight: 700, cursor: "pointer", padding: "5px 4px" }}
              >
                {t("clearAll")}
              </button>
            </div>
          )}

          {/* Grid */}
          {listings.length === 0 ? (
            <div
              style={{
                background: "var(--white)",
                borderRadius: 18,
                border: "1px solid var(--line)",
                padding: "64px 32px",
                textAlign: "center",
              }}
            >
              <p
                style={{
                  fontFamily: "var(--display)",
                  fontWeight: 800,
                  fontSize: 22,
                  color: "var(--ink)",
                  margin: "0 0 10px",
                }}
              >
                {t("emptyTitle")}
              </p>
              <p
                style={{
                  fontFamily: "var(--body)",
                  fontSize: 14,
                  color: "var(--ink-faint)",
                  margin: 0,
                }}
              >
                {t("emptyBody")}{" "}
                <button
                  type="button"
                  onClick={clearAll}
                  style={{ color: "var(--clay-text)", background: "none", border: "none", padding: 0, cursor: "pointer", fontWeight: 600, fontFamily: "var(--body)", fontSize: 14 }}
                >
                  {t("emptyClear")}
                </button>
              </p>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 18,
              }}
              className="lc-grid"
            >
              {listings.map((listing) => (
                <ListingCard
                  key={listing.id}
                  listing={{
                    ...listing,
                    createdAt: listing.createdAt ? new Date(listing.createdAt) : undefined,
                  }}
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {pages > 1 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                marginTop: 36,
              }}
            >
              {currentPage > 1 && (
                <Link
                  href={hrefWith({ page: String(currentPage - 1) })}
                  style={{
                    padding: "8px 18px",
                    border: "1.5px solid var(--line)",
                    borderRadius: 10,
                    fontFamily: "var(--body)",
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: "var(--ink-soft)",
                    textDecoration: "none",
                    background: "var(--white)",
                  }}
                >
                  {t("previous")}
                </Link>
              )}
              <span
                style={{
                  fontFamily: "var(--body)",
                  fontSize: 13.5,
                  color: "var(--ink-faint)",
                }}
              >
                {t("page", { current: currentPage, total: pages })}
              </span>
              {currentPage < pages && (
                <Link
                  href={hrefWith({ page: String(currentPage + 1) })}
                  style={{
                    padding: "8px 18px",
                    border: "1.5px solid var(--line)",
                    borderRadius: 10,
                    fontFamily: "var(--body)",
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: "var(--ink-soft)",
                    textDecoration: "none",
                    background: "var(--white)",
                  }}
                >
                  {t("next")}
                </Link>
              )}
            </div>
          )}
        </section>
      </div>

      <style>{`
        /* Filter toggle shows only where the sidebar is hidden. */
        .mp-filter-toggle { display: none; }
        @media (max-width: 768px) {
          .mp-filter-toggle { display: inline-flex; }
          .mp-body {
            grid-template-columns: minmax(0, 1fr) !important;
            padding: 20px 16px !important;
            gap: 18px !important;
          }
          .mp-body > * { min-width: 0; }
          .mp-sidebar {
            position: static !important;
          }
          .lc-grid {
            grid-template-columns: repeat(2, 1fr) !important;
          }
          /* Sidebar hidden by default on mobile; shown when toggle is active */
          .mp-sidebar {
            display: none;
          }
          .mp-sidebar.mp-sidebar-open {
            display: block;
          }
        }
        @media (max-width: 480px) {
          .lc-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </main>
  );
}
