/**
 * Deployment healthcheck: can this environment reach what the app needs?
 * Run: pnpm healthcheck   (reads .env when there is one)
 *
 *  1. Postgres, through the same Prisma adapter the app uses
 *  2. File storage for the configured STORAGE_MODE (local / blob / s3)
 *  3. Redis, when UPSTASH_REDIS_URL is set (optional: the app falls back to
 *     per-instance memory without it)
 *
 * Exits 1 if a required check fails.
 */

import { existsSync, accessSync, mkdirSync, constants } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { S3Client, HeadBucketCommand } from "@aws-sdk/client-s3";
import Redis from "ioredis";
import { sslForDatabaseUrl } from "../src/lib/db-ssl";

if (existsSync(".env")) process.loadEnvFile(".env");

let exitCode = 0;

function pass(label: string, detail = "") {
  console.log(`  ✅  ${label}${detail ? `  — ${detail}` : ""}`);
}

function fail(label: string, err: unknown) {
  console.log(`  ❌  ${label}  — ${err instanceof Error ? err.message : String(err)}`);
  exitCode = 1;
}

function skip(label: string, detail: string) {
  console.log(`  ➖  ${label}  — ${detail}`);
}

async function checkDatabase() {
  console.log("\n[1] Postgres");
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    fail("DATABASE_URL", "not set");
    return;
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString, ssl: sslForDatabaseUrl(connectionString), max: 1 }),
  });
  try {
    const [row] = await prisma.$queryRaw<[{ now: Date }]>`SELECT NOW() AS now`;
    pass("Connected", `server time ${row.now.toISOString()}`);
    const regions = await prisma.region.count();
    if (regions > 0) pass("Reference data", `${regions} regions`);
    else fail("Reference data", "no regions — run `pnpm db:deploy`");
  } catch (e) {
    fail("Connection failed", e);
  } finally {
    await prisma.$disconnect();
  }
}

async function checkStorage() {
  const mode = process.env.STORAGE_MODE ?? "local";
  console.log(`\n[2] File storage (STORAGE_MODE=${mode})`);

  if (mode === "local") {
    const dir = path.resolve("uploads");
    try {
      mkdirSync(dir, { recursive: true });
      accessSync(dir, constants.W_OK);
      pass("Upload folder is writable", dir);
    } catch (e) {
      fail(`Upload folder ${dir}`, e);
    }
    return;
  }

  if (mode === "blob") {
    if (process.env.BLOB_READ_WRITE_TOKEN) pass("BLOB_READ_WRITE_TOKEN is set");
    else fail("Vercel Blob", "BLOB_READ_WRITE_TOKEN not set");
    return;
  }

  const endpoint = process.env.SUPABASE_S3_ENDPOINT;
  const accessKeyId = process.env.SUPABASE_S3_ACCESS_KEY;
  const secretAccessKey = process.env.SUPABASE_S3_SECRET_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    fail("S3 config", "SUPABASE_S3_ENDPOINT / SUPABASE_S3_ACCESS_KEY / SUPABASE_S3_SECRET_KEY not set");
    return;
  }
  const s3 = new S3Client({
    endpoint,
    region: process.env.SUPABASE_S3_REGION ?? "ap-southeast-1",
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
  });
  for (const bucket of [
    process.env.SUPABASE_PUBLIC_BUCKET ?? "xplosale-public",
    process.env.SUPABASE_PRIVATE_BUCKET ?? "xplosale-private",
  ]) {
    try {
      await s3.send(new HeadBucketCommand({ Bucket: bucket }));
      pass(`Bucket '${bucket}' exists`);
    } catch (e) {
      fail(`Bucket '${bucket}'`, e);
    }
  }
  s3.destroy();
}

async function checkRedis() {
  console.log("\n[3] Redis");
  const url = process.env.UPSTASH_REDIS_URL;
  if (!url) {
    skip("Not configured", "optional; rate limits and live updates stay per instance");
    return;
  }
  const redis = new Redis(url, {
    tls: url.startsWith("rediss://") ? {} : undefined,
    connectTimeout: 8000,
    maxRetriesPerRequest: 2,
    lazyConnect: true,
  });
  try {
    await redis.connect();
    const pong = await redis.ping();
    if (pong === "PONG") pass("PING → PONG");
    else fail("PING", `unexpected reply ${pong}`);
  } catch (e) {
    fail("Connection failed", e);
  } finally {
    redis.disconnect();
  }
}

async function main() {
  console.log("Xplosale healthcheck");
  await checkDatabase();
  await checkStorage();
  await checkRedis();
  console.log(exitCode === 0 ? "\nAll required checks passed.\n" : "\nSome checks failed (see above).\n");
  process.exit(exitCode);
}

main().catch((e) => {
  console.error("Unexpected error:", e);
  process.exit(1);
});
