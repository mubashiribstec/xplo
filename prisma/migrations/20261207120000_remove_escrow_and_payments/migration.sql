-- Remove escrow and payment handling (design v4, section 6.2).
--
-- Xplosale takes no payment and holds no money: buyers pay sellers directly.
-- This drops the escrow ("reservation") table, the shop commission ledger and
-- the billing-webhook idempotency table, with their enums. Dropping a table
-- drops its foreign keys and indexes, including the partial unique index on
-- HELD escrows.
--
-- Written by hand on purpose: `prisma migrate diff` also proposes dropping the
-- search indexes created in raw SQL (idx_*_search, idx_*_trgm). They are not
-- in schema.prisma but are needed, so they are left alone here.
--
-- Deploy order: apply supabase/migrations/20261207000200_remove_escrow_checks.sql
-- to Supabase first, so delete_listing() and delete_my_account() stop reading
-- "EscrowTransaction" before the table is gone.
--
-- Kept on purpose: "Plan" and "Subscription" (the records Play Billing will
-- use), "ShopOrder"/"ShopOrderItem" (old orders, read-only now), the Shop
-- payment-detail columns (shown to buyers as "pay the shop directly") and
-- Shop."billingMode"/"commissionRate" (unused now; see the PR for why they
-- were not dropped).

DROP TABLE IF EXISTS "EscrowTransaction";
DROP TABLE IF EXISTS "CommissionLedgerEntry";
DROP TABLE IF EXISTS "ProcessedWebhookEvent";

DROP TYPE IF EXISTS "EscrowStatus";
DROP TYPE IF EXISTS "CommissionEntryType";
