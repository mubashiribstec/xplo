"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CATEGORIES } from "@/lib/shop-categories";
import { getCountryName } from "@/lib/countries";

/** "PK" → "Pakistan" (or "پاکستان" in Urdu). Falls back to our own list, then the code. */
function countryLabel(code: string, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale, "en"], { type: "region" }).of(code);
    if (name && name !== code) return name;
  } catch {
    // older browsers: fall through
  }
  return getCountryName(code) || code;
}

interface Props {
  initialParams: {
    q?: string;
    category?: string;
    country?: string;
    city?: string;
    regionId?: string;
  };
}

export default function ShopsFilterBar({ initialParams }: Props) {
  const t = useTranslations("shops");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const [q, setQ] = useState(initialParams.q ?? "");
  const [category, setCategory] = useState(initialParams.category ?? "");
  const [country, setCountry] = useState(initialParams.country ?? "");
  const [city, setCity] = useState(initialParams.city ?? "");
  const [regionId, setRegionId] = useState(initialParams.regionId ?? "");

  const [countries, setCountries] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [areas, setAreas] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    void fetch("/api/regions?cascade=countries")
      .then((r) => r.json() as Promise<{ data?: string[] }>)
      .then((j) => { if (j.data) setCountries(j.data); });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!country) { setCities([]); setAreas([]); return; }
    void fetch(`/api/regions?cascade=cities&country=${encodeURIComponent(country)}`)
      .then((r) => r.json() as Promise<{ data?: string[] }>)
      .then((j) => { if (j.data) setCities(j.data); });
  }, [country]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!country || !city) { setAreas([]); return; }
    void fetch(`/api/regions?cascade=areas&country=${encodeURIComponent(country)}&city=${encodeURIComponent(city)}`)
      .then((r) => r.json() as Promise<{ data?: { id: string; name: string }[] }>)
      .then((j) => { if (j.data) setAreas(j.data); });
  }, [country, city]);

  function navigate(params: { q: string; category: string; country: string; city: string; regionId: string }) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) p.set(k, v);
    }
    router.push(`${pathname}?${p.toString()}`);
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    navigate({ q, category, country, city, regionId });
  }

  function handleCountryChange(v: string) {
    setCountry(v); setCity(""); setRegionId("");
    navigate({ q, category, country: v, city: "", regionId: "" });
  }

  function handleCityChange(v: string) {
    setCity(v); setRegionId("");
    navigate({ q, category, country, city: v, regionId: "" });
  }

  function handleAreaChange(v: string) {
    setRegionId(v);
    navigate({ q, category, country, city, regionId: v });
  }

  function handleCategoryChange(v: string) {
    setCategory(v);
    navigate({ q, category: v, country, city, regionId });
  }

  function handleClear() {
    setQ(""); setCategory(""); setCountry(""); setCity(""); setRegionId("");
    router.push(pathname);
  }

  const hasFilters = q || category || country || city || regionId;
  const catLabel = (label: string) => (t.has(`cat.${label}`) ? t(`cat.${label}`) : label);

  return (
    <div style={{ fontFamily: "var(--body)", display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Search row */}
      <form onSubmit={handleSearch} role="search" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t("searchLabel")}
          placeholder={t("searchPlaceholder")}
          style={{
            flex: "1 1 180px", minWidth: 0, padding: "10px 14px", border: "1.5px solid var(--line)",
            borderRadius: 10, fontSize: 14, fontFamily: "var(--body)",
            color: "var(--ink)", background: "var(--white)", outline: "none",
          }}
        />
        <button
          type="submit"
          style={{
            padding: "10px 20px", background: "var(--clay)", color: "var(--on-accent)",
            border: "none", borderRadius: 10, fontSize: 14, fontWeight: 600,
            fontFamily: "var(--body)", cursor: "pointer",
          }}
        >
          {t("search")}
        </button>
        {hasFilters && (
          <button
            type="button"
            onClick={handleClear}
            style={{
              padding: "10px 14px", background: "transparent", color: "var(--ink-faint)",
              border: "1px solid var(--line)", borderRadius: 10, fontSize: 13,
              fontFamily: "var(--body)", cursor: "pointer",
            }}
          >
            {t("clear")}
          </button>
        )}
      </form>

      {/* Filters row */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {/* Category */}
        <select
          aria-label={t("category")}
          value={category}
          onChange={(e) => handleCategoryChange(e.target.value)}
          style={selectStyle}
        >
          <option value="">{t("allCategories")}</option>
          {CATEGORIES.map((c) => <option key={c.label} value={c.label}>{c.icon} {catLabel(c.label)}</option>)}
        </select>

        {/* Country */}
        <select aria-label={t("country")} value={country} onChange={(e) => handleCountryChange(e.target.value)} style={selectStyle}>
          <option value="">{t("allCountries")}</option>
          {countries.map((c) => <option key={c} value={c}>{countryLabel(c, locale)}</option>)}
        </select>

        {/* City */}
        {cities.length > 0 && (
          <select aria-label={t("city")} value={city} onChange={(e) => handleCityChange(e.target.value)} style={selectStyle}>
            <option value="">{t("allCities")}</option>
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}

        {/* Area */}
        {areas.length > 0 && (
          <select aria-label={t("area")} value={regionId} onChange={(e) => handleAreaChange(e.target.value)} style={selectStyle}>
            <option value="">{t("allAreas")}</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}

const selectStyle: React.CSSProperties = {
  padding: "9px 12px",
  border: "1.5px solid var(--line)",
  borderRadius: 9,
  fontSize: 13,
  fontFamily: "var(--body)",
  color: "var(--ink)",
  background: "var(--white)",
  outline: "none",
  cursor: "pointer",
  maxWidth: "100%",
  minWidth: 0,
};
