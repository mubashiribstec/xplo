/**
 * Escrow state machine.
 *
 * Shown to people as a *reservation*: Xplosale does not hold the buyer's
 * money (no licensed payment partner yet), so it must not be called escrow.
 * A reservation keeps the listing for one buyer while they pay the seller
 * directly, and gives either side a dispute path to the admins.
 *
 * Lifecycle:
 *   HELD ──confirm-receipt──▶ RELEASED        (buyer confirms they received it)
 *   HELD ──dispute─────────▶ DISPUTED        (either party opens a dispute)
 *   HELD ──expiry (cron)───▶ EXPIRED         (nobody acted within the hold)
 *   DISPUTED ──resolve─────▶ RELEASED         (admin decides for the seller)
 *   DISPUTED ──resolve─────▶ REFUNDED         (admin decides for the buyer)
 *
 * RELEASED, REFUNDED and EXPIRED are terminal.
 *
 * This is the single source of truth for which transitions are legal. The API
 * routes still enforce auth and use conditional writes for race-safety; they
 * call canTransitionEscrow() for the legality check.
 */

import type { EscrowStatus } from "@prisma/client";

export const ESCROW_TRANSITIONS: Record<EscrowStatus, EscrowStatus[]> = {
  HELD: ["RELEASED", "DISPUTED", "EXPIRED"],
  DISPUTED: ["RELEASED", "REFUNDED"],
  RELEASED: [],
  REFUNDED: [],
  EXPIRED: [],
};

/** How long a reservation keeps a listing for one buyer. */
export const RESERVATION_HOLD_HOURS = 48;

/** When a reservation made at `from` lapses. */
export function reservationExpiry(from: Date = new Date()): Date {
  return new Date(from.getTime() + RESERVATION_HOLD_HOURS * 60 * 60 * 1000);
}

/** Whether an escrow may move from `from` to `to`. */
export function canTransitionEscrow(from: EscrowStatus, to: EscrowStatus): boolean {
  return ESCROW_TRANSITIONS[from]?.includes(to) ?? false;
}
