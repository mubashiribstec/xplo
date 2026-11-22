import { z } from "zod";

// z.coerce.boolean() turns any non-empty string — including "false" and "0" —
// into true. Parse boolean flags explicitly instead.
const envBool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === "" ? fallback : ["true", "1", "yes", "on"].includes(v.trim().toLowerCase())));

const envSchema = z.object({
  // Database
  DATABASE_URL: z.string().url(),
  // Only the Prisma CLI uses DIRECT_URL (schema pushes); the app runs on DATABASE_URL.
  DIRECT_URL: z.string().url().optional(),

  // NextAuth
  NEXTAUTH_SECRET: z.string().min(32),
  NEXTAUTH_URL: z.string().url().default("http://localhost:3000"),
  SESSION_MAX_AGE_DAYS: z.coerce.number().int().positive().default(30),

  // Storage — "local" (server disk: Docker), "blob" (Vercel Blob) or "s3"
  // (Supabase Storage or any S3-compatible service). See src/core/adapters/storage.ts.
  STORAGE_MODE: z.enum(["local", "blob", "s3"]).default("local"),
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  // Signs private file links; derived from NEXTAUTH_SECRET when unset.
  STORAGE_SIGNING_SECRET: z.string().min(32).optional(),
  SUPABASE_S3_ENDPOINT: z.string().url().optional(),
  SUPABASE_S3_REGION: z.string().default("ap-southeast-1"),
  SUPABASE_S3_ACCESS_KEY: z.string().optional(),
  SUPABASE_S3_SECRET_KEY: z.string().optional(),
  SUPABASE_PUBLIC_BUCKET: z.string().default("xplosale-public"),
  SUPABASE_PRIVATE_BUCKET: z.string().default("xplosale-private"),

  // Redis — Node.js (ioredis) + optional REST API for Edge runtime.
  // Optional: without it, rate limits/caches fall back to per-instance memory
  // and realtime events only reach clients on the same server instance.
  UPSTASH_REDIS_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

  // App
  CNIC_HASH_SALT: z.string().min(32),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Cron secret sent by the scheduled maintenance jobs (src/lib/cron-auth.ts).
  // RECOMMENDATION_CRON_SECRET is the old name and is still accepted.
  CRON_SECRET: z.string().min(16).optional(),
  RECOMMENDATION_CRON_SECRET: z.string().min(16).optional(),

  // Admin two-factor sign-in: 32 random bytes, base64 or hex, used to encrypt
  // each admin's TOTP secret at rest (src/lib/totp.ts).
  ADMIN_TOTP_KEY: z.string().min(32).optional(),

  // Recommendation engine config
  RECOMMENDATION_BATCH_SIZE: z.coerce.number().int().positive().default(200),
  INVITE_TO_APPLY_DAILY_CAP_PER_COMPANY: z.coerce.number().int().positive().default(20),
  INVITE_TO_APPLY_MONTHLY_CAP_PER_CANDIDATE: z.coerce.number().int().positive().default(5),

  // Search config
  SEARCH_AUTOSUGGEST_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),

  // Google OAuth
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  // Email — SMTP magic-link provider (NextAuth) + Resend API for transactional mail
  EMAIL_SERVER: z.string().optional(),
  EMAIL_FROM: z.string().email().default("noreply@xplosale.com"),
  RESEND_API_KEY: z.string().optional(),

  // Admin bootstrap — one-time token required to self-promote via POST /api/admin/bootstrap
  // Remove this variable from the environment after the first admin is created.
  ADMIN_BOOTSTRAP_TOKEN: z.string().min(16).optional(),

  // Billing / subscriptions
  PAYMENT_PROVIDER: z.enum(["mock", "stripe", "jazzcash", "easypaisa"]).default("mock"),
  // Mock checkout activates Premium without taking money. Off unless asked
  // for, and never honoured in production (src/core/adapters/payment.ts).
  PAYMENT_MOCK: envBool(false),
  PREMIUM_PRICE_PKR: z.coerce.number().int().positive().default(1500),
  // Default platform commission rate (%) applied to a shop that opts into
  // commission billing until an admin sets a per-shop rate.
  DEFAULT_COMMISSION_RATE_PCT: z.coerce.number().min(0).max(100).default(5),
  BILLING_CURRENCY: z.string().default("PKR"),
  // Required (≥32 chars) once a real provider is configured in production.
  BILLING_WEBHOOK_SECRET: z.string().optional(),

  // Analytics
  NEXT_PUBLIC_ANALYTICS_ENABLED: envBool(false),

  // App URL
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),

  // Error capture + logging
  LOG_DIR: z.string().default("./logs"),
  EXPORT_DIR: z.string().default("./exports"),
  LOG_RETENTION_DAYS: z.coerce.number().int().positive().default(14),
  LOG_MAX_DIR_MB: z.coerce.number().int().positive().default(500),
  ERRORLOG_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
});

export type Env = z.infer<typeof envSchema>;

// `next build` evaluates route modules while collecting page data, but CI
// builders (Vercel, Docker) usually only have the
// real secrets at runtime. During the build phase, fill required values with
// inert placeholders instead of failing; they are never used to connect
// anywhere, and runtime still requires the real values.
const IS_BUILD_PHASE = process.env.NEXT_PHASE === "phase-production-build";
const BUILD_PLACEHOLDERS: Record<string, string> = {
  DATABASE_URL: "postgresql://build:build@localhost:5432/build",
  NEXTAUTH_SECRET: "build-phase-placeholder-secret-not-used-at-runtime",
  CNIC_HASH_SALT: "build-phase-placeholder-salt-not-used-at-runtime",
};

function loadEnv(): Env {
  const source = IS_BUILD_PHASE ? { ...BUILD_PLACEHOLDERS, ...process.env } : process.env;
  const result = envSchema.safeParse(source);
  if (!result.success) {
    console.error("Invalid environment variables:", result.error.flatten().fieldErrors);
    throw new Error("Invalid environment variables. Check .env and .env.example.");
  }
  const data = result.data;
  if (
    !IS_BUILD_PHASE &&
    data.NODE_ENV === "production" &&
    data.PAYMENT_PROVIDER !== "mock" &&
    (data.BILLING_WEBHOOK_SECRET ?? "").length < 32
  ) {
    throw new Error("BILLING_WEBHOOK_SECRET (at least 32 characters) is required for a real payment provider");
  }
  if (!IS_BUILD_PHASE && process.env.VERCEL && data.STORAGE_MODE === "local") {
    // Vercel functions have no persistent disk: uploads would vanish.
    throw new Error('STORAGE_MODE=local cannot work on Vercel — use "blob" or "s3"');
  }
  if (!IS_BUILD_PHASE && data.STORAGE_MODE === "blob" && !data.BLOB_READ_WRITE_TOKEN) {
    throw new Error("STORAGE_MODE=blob requires BLOB_READ_WRITE_TOKEN (connect a private Blob store in Vercel)");
  }
  if (data.STORAGE_MODE === "s3" && !IS_BUILD_PHASE) {
    const missing = (["SUPABASE_S3_ENDPOINT", "SUPABASE_S3_ACCESS_KEY", "SUPABASE_S3_SECRET_KEY"] as const).filter(
      (k) => !data[k]
    );
    if (missing.length > 0) {
      throw new Error(`STORAGE_MODE=s3 requires: ${missing.join(", ")}`);
    }
  }
  return data;
}

declare global {
  var __env: Env | undefined;
}

export const env = globalThis.__env ?? (globalThis.__env = loadEnv());
