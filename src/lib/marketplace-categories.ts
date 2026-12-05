/** Marketplace categories — the single source of truth for /m filters, the sell form and the API. */
export const MARKETPLACE_CATEGORIES = [
  "Vehicles",
  "Mobiles",
  "Electronics",
  "Property",
  "Home & Living",
  "Appliances",
  "Fashion",
  "Gaming",
  "Other",
] as const;

export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];

const LEGACY: Record<string, MarketplaceCategory> = {
  real_estate: "Property",
  property: "Property",
  cars: "Vehicles",
  vehicles: "Vehicles",
  mobiles: "Mobiles",
  electronics: "Electronics",
};

/** Maps a category value (current label or a legacy slug) to a known category, or null. */
export function toMarketplaceCategory(value: string | null | undefined): MarketplaceCategory | null {
  if (!value) return null;
  const exact = MARKETPLACE_CATEGORIES.find((c) => c === value);
  if (exact) return exact;
  return LEGACY[value.trim().toLowerCase()] ?? MARKETPLACE_CATEGORIES.find((c) => c.toLowerCase() === value.trim().toLowerCase()) ?? null;
}
