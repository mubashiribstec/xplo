-- Reservations lapse on their own (src/app/api/cron/expire-reservations).
ALTER TYPE "EscrowStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TABLE "EscrowTransaction" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "EscrowTransaction_status_expiresAt_idx"
  ON "EscrowTransaction" ("status", "expiresAt");

-- Admin two-factor sign-in (src/lib/totp.ts).
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "totpSecretEnc"   TEXT,
  ADD COLUMN IF NOT EXISTS "totpEnabledAt"   TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "totpLastCounter" INTEGER,
  ADD COLUMN IF NOT EXISTS "mfaSessionId"    TEXT,
  ADD COLUMN IF NOT EXISTS "mfaVerifiedAt"   TIMESTAMP(3);

-- Required arrays need an empty default: `prisma db push` dropped the ones the
-- earlier migrations set, after which creating a user or seller profile
-- without these fields failed. The schema now declares @default([]).
ALTER TABLE "User" ALTER COLUMN "bannedSections" SET DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ALTER COLUMN "bannedMarketplaceCategories" SET DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ALTER COLUMN "bannedJobCategories" SET DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "SellerProfile" ALTER COLUMN "badges" SET DEFAULT ARRAY[]::TEXT[];
