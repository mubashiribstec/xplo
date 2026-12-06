/**
 * Switches for features that exist in the code but are not offered yet.
 *
 * Reservations (the 48-hour hold on a listing, "escrow" in the code) are off
 * by default: Xplosale does not take part in payments, so the site must not
 * promise holds or dispute handling. Set NEXT_PUBLIC_RESERVATIONS_ENABLED=true
 * at build time to bring the widget and badges back.
 */
export const RESERVATIONS_ENABLED = process.env.NEXT_PUBLIC_RESERVATIONS_ENABLED === "true";
