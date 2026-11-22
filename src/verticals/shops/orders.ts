/**
 * Shop order state machine (shopkeeper-driven transitions).
 *
 *   PENDING ──────────▶ CONFIRMED | CANCELLED
 *   PAYMENT_SUBMITTED ─▶ CONFIRMED | CANCELLED
 *   CONFIRMED ────────▶ PREPARING | CANCELLED
 *   PREPARING ────────▶ READY | CANCELLED
 *   READY ────────────▶ COMPLETED
 *   COMPLETED / CANCELLED are terminal.
 *
 * Single source of truth for what a shopkeeper may do to an order. The order
 * API route enforces auth/ownership and calls canTransitionOrder() for the
 * legality check.
 */

import { Prisma, type OrderStatus } from "@prisma/client";

export const SHOPKEEPER_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  PAYMENT_SUBMITTED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

/** Whether a shopkeeper may move an order from `from` to `to`. */
export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return SHOPKEEPER_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Real-time channel a shopkeeper's manage page listens on for new orders.
 * Lives here, not in the route file: a route.ts may only export HTTP handlers
 * and route segment config.
 */
export function shopOrdersChannel(shopId: string): string {
  return `rt:shop:${shopId}:orders`;
}

export interface OrderItemInput {
  productId: string;
  quantity: number;
}

export interface PricedProduct {
  id: string;
  name: string;
  priceMin: Prisma.Decimal | number | string | null;
}

export interface OrderLine {
  productId: string;
  name: string;
  priceSnapshot: Prisma.Decimal;
  quantity: number;
}

/** Largest quantity of one product in one order, after duplicates are merged. */
export const MAX_LINE_QUANTITY = 100;

/** The same product listed twice becomes one line with the quantities added. */
export function mergeOrderItems(items: OrderItemInput[]): OrderItemInput[] {
  const merged = new Map<string, number>();
  for (const item of items) {
    merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity);
  }
  return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
}

/**
 * Price an order from the products as stored, never from the client.
 *
 * Money is Decimal end to end: a float total drifts on prices like 0.1. A
 * product without a price cannot be ordered — it used to go through at 0.
 */
export function priceOrder(
  items: OrderItemInput[],
  products: PricedProduct[],
): { ok: true; lines: OrderLine[]; total: Prisma.Decimal } | { ok: false; error: string } {
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines: OrderLine[] = [];
  let total = new Prisma.Decimal(0);

  for (const item of mergeOrderItems(items)) {
    const product = byId.get(item.productId);
    if (!product) return { ok: false, error: "One or more products are unavailable" };
    if (product.priceMin === null || product.priceMin === undefined) {
      return { ok: false, error: `"${product.name}" has no price yet and cannot be ordered` };
    }
    if (item.quantity > MAX_LINE_QUANTITY) {
      return { ok: false, error: `At most ${MAX_LINE_QUANTITY} of one product per order` };
    }
    const price = new Prisma.Decimal(product.priceMin);
    total = total.plus(price.times(item.quantity));
    lines.push({ productId: product.id, name: product.name, priceSnapshot: price, quantity: item.quantity });
  }

  return { ok: true, lines, total };
}
