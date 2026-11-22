import { describe, it, expect } from "vitest";
import { Prisma } from "@prisma/client";
import { mergeOrderItems, priceOrder } from "@/verticals/shops/orders";

const products = [
  { id: "p1", name: "Tea", priceMin: new Prisma.Decimal("0.10") },
  { id: "p2", name: "Cup", priceMin: new Prisma.Decimal("0.20") },
  { id: "p3", name: "Mystery", priceMin: null },
];

describe("order pricing", () => {
  it("adds money exactly (no float drift)", () => {
    const priced = priceOrder([{ productId: "p1", quantity: 1 }, { productId: "p2", quantity: 1 }], products);
    expect(priced.ok && priced.total.toString()).toBe("0.3");
  });

  it("merges the same product listed twice", () => {
    expect(mergeOrderItems([{ productId: "p1", quantity: 2 }, { productId: "p1", quantity: 3 }])).toEqual([
      { productId: "p1", quantity: 5 },
    ]);
    const priced = priceOrder([{ productId: "p1", quantity: 2 }, { productId: "p1", quantity: 3 }], products);
    expect(priced.ok && priced.lines).toHaveLength(1);
    expect(priced.ok && priced.total.toString()).toBe("0.5");
  });

  it("refuses unpriced, unknown and over-quantity lines", () => {
    expect(priceOrder([{ productId: "p3", quantity: 1 }], products).ok).toBe(false);
    expect(priceOrder([{ productId: "nope", quantity: 1 }], products).ok).toBe(false);
    expect(priceOrder([{ productId: "p1", quantity: 60 }, { productId: "p1", quantity: 60 }], products).ok).toBe(false);
  });
});
