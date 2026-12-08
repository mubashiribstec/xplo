"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";

interface Stats {
  products: number;
  views: number | null;
}

interface Props {
  shopId: string;
}

/**
 * At-a-glance numbers for the shop owner. Xplosale takes no orders or
 * payments: customers message the shop, so enquiries live in Messages.
 */
export default function ShopOverviewDashboard({ shopId }: Props) {
  const [stats, setStats] = useState<Stats | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/shops/${shopId}/stats`);
      if (res.ok) {
        const json = await res.json() as { data: Stats };
        setStats(json.data);
      }
    } catch { /* ignore */ }
  }, [shopId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const cards: { label: string; value: string }[] = stats
    ? [
        { label: "Products", value: String(stats.products) },
        ...(stats.views != null ? [{ label: "Views (30d)", value: String(stats.views) }] : []),
      ]
    : [];

  return (
    <div style={{ marginBottom: 20, fontFamily: "var(--body)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 12, flexWrap: "wrap" }}>
        <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".07em", textTransform: "uppercase", color: "var(--ink-faint)", margin: 0 }}>
          Overview
        </p>
        <Link href="/chat" style={{ fontSize: 13, fontWeight: 600, color: "var(--clay-text)", textDecoration: "none" }}>
          Customer messages →
        </Link>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 12 }}>
        {!stats
          ? Array.from({ length: 2 }).map((_, i) => (
              <div key={i} style={{ background: "var(--white)", border: "1px solid var(--line)", borderRadius: 14, padding: "16px 18px", height: 74 }} />
            ))
          : cards.map((c) => (
              <div
                key={c.label}
                style={{ background: "var(--white)", border: "1px solid var(--line)", borderRadius: 14, padding: "16px 18px" }}
              >
                <p style={{ fontSize: 22, fontWeight: 800, color: "var(--ink)", margin: "0 0 2px", lineHeight: 1.1 }}>
                  {c.value}
                </p>
                <p style={{ fontSize: 12, color: "var(--ink-faint)", margin: 0 }}>{c.label}</p>
              </div>
            ))}
      </div>
    </div>
  );
}
