-- Hot-path and foreign-key indexes (flagged by the Supabase performance
-- advisor and the 20260604030000_security_audit_indexes migration, now
-- declared in schema.prisma so `prisma db push` keeps them).
-- IF NOT EXISTS: some already exist on databases that ran that migration.
CREATE INDEX IF NOT EXISTS "User_role_idx" ON "User"("role");
CREATE INDEX IF NOT EXISTS "User_verificationStatus_idx" ON "User"("verificationStatus");
CREATE INDEX IF NOT EXISTS "User_createdAt_idx" ON "User"("createdAt");
CREATE INDEX IF NOT EXISTS "User_bannedAt_idx" ON "User"("bannedAt");
CREATE INDEX IF NOT EXISTS "ChatRoom_participantAId_participantBId_idx" ON "ChatRoom"("participantAId", "participantBId");
CREATE INDEX IF NOT EXISTS "ChatRoom_participantBId_idx" ON "ChatRoom"("participantBId");
CREATE INDEX IF NOT EXISTS "Listing_sellerProfileId_status_idx" ON "Listing"("sellerProfileId", "status");
CREATE INDEX IF NOT EXISTS "ListingImage_listingId_order_idx" ON "ListingImage"("listingId", "order");
CREATE INDEX IF NOT EXISTS "EscrowTransaction_buyerId_listingId_idx" ON "EscrowTransaction"("buyerId", "listingId");
CREATE INDEX IF NOT EXISTS "EscrowTransaction_sellerId_idx" ON "EscrowTransaction"("sellerId");
CREATE INDEX IF NOT EXISTS "EscrowTransaction_listingId_idx" ON "EscrowTransaction"("listingId");
CREATE INDEX IF NOT EXISTS "Company_ownerId_idx" ON "Company"("ownerId");
CREATE INDEX IF NOT EXISTS "EmployerProfile_companyId_idx" ON "EmployerProfile"("companyId");
CREATE INDEX IF NOT EXISTS "Application_jobSeekerId_createdAt_idx" ON "Application"("jobSeekerId", "createdAt");
CREATE INDEX IF NOT EXISTS "Account_userId_idx" ON "Account"("userId");
CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON "Session"("userId");
CREATE INDEX IF NOT EXISTS "ShopProductImage_productId_order_idx" ON "ShopProductImage"("productId", "order");
CREATE INDEX IF NOT EXISTS "ShopOrderItem_orderId_idx" ON "ShopOrderItem"("orderId");
CREATE INDEX IF NOT EXISTS "ShopOrderItem_productId_idx" ON "ShopOrderItem"("productId");

-- Not expressible in schema.prisma (partial index): at most one HELD escrow per
-- listing — the atomic backstop against double-escrow races. Re-asserted here
-- because `prisma db push` drops it.
CREATE UNIQUE INDEX IF NOT EXISTS "EscrowTransaction_listingId_held_key"
  ON "EscrowTransaction" ("listingId")
  WHERE status = 'HELD';
