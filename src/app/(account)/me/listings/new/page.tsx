"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MARKETPLACE_CATEGORIES, type MarketplaceCategory } from "@/lib/marketplace-categories";

interface Region {
  id: string;
  name: string;
  slug: string;
  city: string;
}

const PROPERTY_TYPES = [
  ["HOUSE", "House"],
  ["APARTMENT", "Apartment"],
  ["PLOT", "Plot"],
  ["COMMERCIAL", "Commercial"],
  ["OTHER", "Other"],
] as const;
const AREA_UNITS = ["Marla", "Kanal", "sqft", "sqyd", "acre"];
const CONDITIONS = [
  ["USED", "Used"],
  ["NEW", "New"],
  ["REFURBISHED", "Refurbished"],
] as const;

const card: React.CSSProperties = {
  background: "var(--white)",
  border: "1px solid var(--line)",
  borderRadius: 18,
  padding: "clamp(18px, 4vw, 24px)",
  display: "flex",
  flexDirection: "column",
  gap: 16,
};
const labelStyle: React.CSSProperties = { display: "block", fontSize: 13, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 };
const inputStyle: React.CSSProperties = {
  width: "100%",
  minHeight: 44,
  padding: "10px 12px",
  borderRadius: 10,
  border: "1.5px solid var(--line)",
  background: "var(--paper)",
  color: "var(--ink)",
  fontSize: 15,
  fontFamily: "var(--body)",
};
const hint: React.CSSProperties = { fontSize: 12, color: "var(--ink-faint)", margin: "4px 0 0" };

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      style={{
        minHeight: 40,
        padding: "8px 14px",
        borderRadius: 999,
        border: `1.5px solid ${active ? "var(--clay)" : "var(--line)"}`,
        background: active ? "var(--clay)" : "var(--white)",
        color: active ? "var(--on-accent)" : "var(--ink-soft)",
        fontSize: 14,
        fontWeight: 600,
        cursor: "pointer",
        fontFamily: "var(--body)",
      }}
    >
      {children}
    </button>
  );
}

export default function NewListingPage() {
  const router = useRouter();
  const [regions, setRegions] = useState<Region[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<MarketplaceCategory | "">("");
  const [form, setForm] = useState({
    title: "",
    description: "",
    price: "",
    regionId: "",
    condition: "USED",
    negotiable: true,
    deliveryAvailable: false,
    propertyType: "",
    beds: "",
    baths: "",
    areaValue: "",
    areaUnit: "Marla",
  });
  const isProperty = category === "Property";

  useEffect(() => {
    fetch("/api/regions")
      .then((r) => r.json())
      .then(({ data }) => { if (data) setRegions(data as Region[]); })
      .catch(() => {});
  }, []);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!category) {
      setError("Choose a category first.");
      return;
    }
    setLoading(true);
    setError(null);

    const body: Record<string, unknown> = {
      title: form.title.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      category,
      regionId: form.regionId,
      negotiable: form.negotiable,
      deliveryAvailable: form.deliveryAvailable,
    };
    if (isProperty) {
      if (form.propertyType) body.propertyType = form.propertyType;
      if (form.beds) body.beds = parseInt(form.beds, 10);
      if (form.baths) body.baths = parseInt(form.baths, 10);
      if (form.areaValue) {
        body.areaValue = parseFloat(form.areaValue);
        body.areaUnit = form.areaUnit;
      }
    } else {
      body.condition = form.condition;
    }

    try {
      const res = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: boolean; data?: { id: string }; error?: string; details?: Record<string, string[]> }
        | null;
      if (!res.ok || !json?.ok) {
        const firstDetail = json?.details ? Object.values(json.details).flat()[0] : undefined;
        setError(firstDetail ?? json?.error ?? "Couldn't create the listing. Please try again.");
        return;
      }
      // Photos are added on the next screen.
      router.push(`/me/listings/${json.data!.id}/edit`);
    } catch {
      setError("Network error — check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "var(--paper)", fontFamily: "var(--body)" }}>
      <div style={{ maxWidth: 680, margin: "0 auto", padding: "clamp(20px, 4vw, 40px) 16px 60px" }}>
        <Link href="/me/listings" style={{ fontSize: 14, color: "var(--ink-faint)", textDecoration: "none" }}>
          ← My listings
        </Link>
        <h1 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: "clamp(26px, 5vw, 34px)", color: "var(--ink)", margin: "8px 0 4px" }}>
          Sell something
        </h1>
        <p style={{ fontSize: 14, color: "var(--ink-faint)", margin: "0 0 22px" }}>
          Step 1 of 2 — details. You&apos;ll add photos next. Listings are reviewed before they go live.
        </p>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section style={card} aria-labelledby="cat-heading">
            <h2 id="cat-heading" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: 0 }}>What are you selling?</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {MARKETPLACE_CATEGORIES.map((c) => (
                <Chip key={c} active={category === c} onClick={() => setCategory(c)}>{c}</Chip>
              ))}
            </div>
          </section>

          <section style={card}>
            <div>
              <label htmlFor="title" style={labelStyle}>Title</label>
              <input id="title" required minLength={5} maxLength={200} value={form.title} onChange={(e) => set("title", e.target.value)}
                placeholder={isProperty ? "e.g. 5 Marla house in DHA Phase 6" : "e.g. iPhone 13, 128GB, PTA approved"} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="description" style={labelStyle}>Description</label>
              <textarea id="description" required minLength={20} maxLength={5000} rows={5} value={form.description}
                onChange={(e) => set("description", e.target.value)}
                placeholder="Condition, age, what's included, reason for selling…" style={{ ...inputStyle, resize: "vertical" }} />
              <p style={hint}>{form.description.trim().length}/20 characters minimum</p>
            </div>
            <div className="x-grid-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label htmlFor="price" style={labelStyle}>Price (PKR)</label>
                <input id="price" required type="number" inputMode="numeric" min={1} step={1} value={form.price}
                  onChange={(e) => set("price", e.target.value)} placeholder="e.g. 85000" style={inputStyle} />
              </div>
              <div>
                <label htmlFor="region" style={labelStyle}>Location</label>
                <select id="region" required value={form.regionId} onChange={(e) => set("regionId", e.target.value)} style={inputStyle}>
                  <option value="">Select area…</option>
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>{r.name === r.city ? r.name : `${r.name}, ${r.city}`}</option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "var(--ink-soft)", minHeight: 40 }}>
                <input type="checkbox" checked={form.negotiable} onChange={(e) => set("negotiable", e.target.checked)} style={{ width: 18, height: 18 }} />
                Price is negotiable
              </label>
              {!isProperty && (
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "var(--ink-soft)", minHeight: 40 }}>
                  <input type="checkbox" checked={form.deliveryAvailable} onChange={(e) => set("deliveryAvailable", e.target.checked)} style={{ width: 18, height: 18 }} />
                  I can deliver
                </label>
              )}
            </div>
          </section>

          {category && !isProperty && (
            <section style={card} aria-labelledby="cond-heading">
              <h2 id="cond-heading" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: 0 }}>Condition</h2>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {CONDITIONS.map(([value, label]) => (
                  <Chip key={value} active={form.condition === value} onClick={() => set("condition", value)}>{label}</Chip>
                ))}
              </div>
            </section>
          )}

          {isProperty && (
            <section style={card} aria-labelledby="prop-heading">
              <h2 id="prop-heading" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: 0 }}>Property details</h2>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {PROPERTY_TYPES.map(([value, label]) => (
                  <Chip key={value} active={form.propertyType === value} onClick={() => set("propertyType", form.propertyType === value ? "" : value)}>{label}</Chip>
                ))}
              </div>
              <div className="x-grid-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label htmlFor="beds" style={labelStyle}>Bedrooms</label>
                  <input id="beds" type="number" inputMode="numeric" min={1} max={50} value={form.beds} onChange={(e) => set("beds", e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label htmlFor="baths" style={labelStyle}>Bathrooms</label>
                  <input id="baths" type="number" inputMode="numeric" min={1} max={50} value={form.baths} onChange={(e) => set("baths", e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label htmlFor="area" style={labelStyle}>Area</label>
                  <input id="area" type="number" inputMode="decimal" min={0} step="any" value={form.areaValue} onChange={(e) => set("areaValue", e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label htmlFor="unit" style={labelStyle}>Unit</label>
                  <select id="unit" value={form.areaUnit} onChange={(e) => set("areaUnit", e.target.value)} style={inputStyle}>
                    {AREA_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>
            </section>
          )}

          {error && (
            <p role="alert" style={{ margin: 0, padding: "12px 14px", borderRadius: 10, background: "rgba(160,78,55,.1)", border: "1px solid var(--clay)", color: "var(--clay)", fontSize: 14 }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              minHeight: 50,
              borderRadius: 12,
              border: "none",
              background: "var(--clay)",
              color: "var(--on-accent)",
              fontSize: 16,
              fontWeight: 700,
              cursor: loading ? "wait" : "pointer",
              opacity: loading ? 0.7 : 1,
              fontFamily: "var(--body)",
            }}
          >
            {loading ? "Saving…" : "Continue to photos →"}
          </button>
        </form>
      </div>
    </main>
  );
}
