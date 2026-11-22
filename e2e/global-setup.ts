/**
 * Playwright global setup:
 * 1. Wires up the test database
 * 2. Seeds three users (BASIC, VERIFIED, ADMIN)
 * 3. Mints JWT session cookies for each and saves them to files
 *    so individual tests can inject them via storageState
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { encode } from "@auth/core/jwt";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://xplosale_test:xplosale_test@localhost:5432/xplosale_test";
const SECRET = process.env.NEXTAUTH_SECRET ?? "0zxW7RvOoIwsaNqdYLk8aJfs6DBT5RH42zPhvTPstEQ=";
const COOKIE_NAME = "authjs.session-token";
const STATE_DIR = path.join(__dirname, ".auth");

async function mintSession(userId: string, role: string, opts: { mfa?: boolean } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const token = await encode({
    token: {
      sub: userId,
      id: userId,
      role,
      sid: `test-sid-${userId}`,
      // Admins must have passed the second factor (session-user.ts).
      ...(opts.mfa ? { mfaAt: now } : {}),
      phone: null,
      bannedAt: null,
      tokenVersion: 0,
      roleRefreshedAt: now,
      iat: now,
      exp: now + 30 * 24 * 60 * 60,
      jti: `test-${userId}`,
    },
    secret: SECRET,
    salt: COOKIE_NAME,
  });
  return token;
}

function storageState(cookieValue: string) {
  return {
    cookies: [
      {
        name: COOKIE_NAME,
        value: cookieValue,
        domain: "localhost",
        path: "/",
        expires: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
        httpOnly: true,
        secure: false,
        sameSite: "Lax" as const,
      },
    ],
    origins: [],
  };
}

async function setup() {
  fs.mkdirSync(STATE_DIR, { recursive: true });

  // Build the test DB the way production is built: the migration history,
  // then `db push` for what the history does not yet cover (production is
  // deployed with `pnpm db:deploy`), then the search and reference SQL.
  const root = path.resolve(__dirname, "..");
  const dbEnv = { ...process.env, DATABASE_URL: TEST_DB, DIRECT_URL: TEST_DB };
  for (const cmd of [
    "pnpm exec prisma migrate deploy",
    "pnpm exec prisma db push",
    "pnpm exec prisma db execute --file prisma/migrations/search_infra.sql",
    "pnpm exec prisma db execute --file prisma/reference-data.sql",
  ]) {
    execSync(cmd, { cwd: root, stdio: "inherit", env: dbEnv });
  }

  // Prisma 7 takes the connection through a driver adapter, as the app does
  // (src/lib/prisma.ts); the old `datasources` option no longer exists.
  process.env.DATABASE_URL = TEST_DB;
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DB }) });

  await prisma.$connect();

  // Clean slate
  await prisma.notification.deleteMany();
  await prisma.application.deleteMany();
  await prisma.jobPosting.deleteMany();
  await prisma.listing.deleteMany();
  await prisma.session.deleteMany().catch(() => {});
  await prisma.account.deleteMany().catch(() => {});
  // Audit rows reference their admin (e.g. ENABLE_2FA), so they go first.
  await prisma.adminActionLog.deleteMany();
  await prisma.user.deleteMany();

  // Seed users
  const basicUser = await prisma.user.create({
    data: {
      id: "test-basic-user-01",
      phone: "+15550000001",
      name: "Basic User",
      role: "USER",
      verificationStatus: "UNVERIFIED",
    },
  });

  const verifiedUser = await prisma.user.create({
    data: {
      id: "test-verified-user-01",
      phone: "+15550000002",
      name: "Verified User",
      role: "USER",
      verificationStatus: "VERIFIED",
    },
  });

  const adminUser = await prisma.user.create({
    data: {
      id: "test-admin-user-01",
      phone: "+15550000003",
      name: "Admin User",
      role: "ADMIN",
      username: "testadmin",
      verificationStatus: "VERIFIED",
    },
  });

  // Seed job seeker profiles
  await prisma.jobSeekerProfile.createMany({
    data: [
      { userId: basicUser.id, recruiterDiscoverable: true },
      // A résumé on file, so the apply endpoint reaches its job lookup.
      { userId: verifiedUser.id, recruiterDiscoverable: true, resumeUrl: "resumes/test-verified-user-01/e2e.pdf" },
    ],
  });

  await prisma.$disconnect();

  // Mint JWT cookies
  const basicJwt = await mintSession(basicUser.id, "USER");
  const verifiedJwt = await mintSession(verifiedUser.id, "USER");
  const adminJwt = await mintSession(adminUser.id, "ADMIN", { mfa: true });
  // The same admin before the second factor, for the 2FA gate tests.
  const adminPendingJwt = await mintSession(adminUser.id, "ADMIN");

  fs.writeFileSync(
    path.join(STATE_DIR, "basic.json"),
    JSON.stringify(storageState(basicJwt))
  );
  fs.writeFileSync(
    path.join(STATE_DIR, "verified.json"),
    JSON.stringify(storageState(verifiedJwt))
  );
  fs.writeFileSync(
    path.join(STATE_DIR, "admin.json"),
    JSON.stringify(storageState(adminJwt))
  );
  fs.writeFileSync(
    path.join(STATE_DIR, "admin-pending-2fa.json"),
    JSON.stringify(storageState(adminPendingJwt))
  );

  console.log("[setup] Test users seeded and session cookies written to e2e/.auth/");
}

export default setup;
