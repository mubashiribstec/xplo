import "dotenv/config";

// `pnpm validate:env` — check the environment before a deploy (Docker: run it
// with the server's .env; Vercel: `vercel env pull` first).

const REQUIRED = ["DATABASE_URL", "NEXTAUTH_SECRET", "NEXTAUTH_URL", "CNIC_HASH_SALT", "CRON_SECRET"] as const;

const RECOMMENDED = ["DIRECT_URL", "ADMIN_TOTP_KEY", "STORAGE_SIGNING_SECRET"] as const;

const STORAGE_REQUIRED: Record<string, readonly string[]> = {
  local: [],
  s3: ["SUPABASE_S3_ENDPOINT", "SUPABASE_S3_ACCESS_KEY", "SUPABASE_S3_SECRET_KEY"],
  blob: ["BLOB_READ_WRITE_TOKEN"],
};

let errors = 0;
let warnings = 0;

function check(key: string, value: string | undefined, rules: { minLen?: number; isUrl?: boolean } = {}, optional = false) {
  const fail = (why: string) => {
    if (optional) {
      console.warn(`  !  ${key}: ${why} (recommended)`);
      warnings++;
    } else {
      console.error(`  ✗  ${key}: ${why}`);
      errors++;
    }
  };
  if (!value) return fail("missing");
  if (rules.minLen && value.length < rules.minLen) return fail(`too short (min ${rules.minLen} chars)`);
  if (rules.isUrl) {
    try {
      new URL(value);
    } catch {
      return fail("not a valid URL");
    }
  }
  console.log(`  ✓  ${key}`);
}

const rulesFor = (key: string) =>
  key.endsWith("_URL") ? { isUrl: true } : key.includes("SECRET") || key.includes("SALT") || key.includes("KEY") ? { minLen: 32 } : {};

console.log("\n── Required ───────────────────────────────────");
for (const key of REQUIRED) check(key, process.env[key], key === "CRON_SECRET" ? { minLen: 16 } : rulesFor(key));

console.log("\n── Recommended ────────────────────────────────");
for (const key of RECOMMENDED) check(key, process.env[key], rulesFor(key), true);

const storageMode = process.env.STORAGE_MODE ?? "local";
console.log(`\n── Storage (STORAGE_MODE=${storageMode}) ──────────────`);
const storageKeys = STORAGE_REQUIRED[storageMode];
if (!storageKeys) {
  console.error(`  ✗  STORAGE_MODE must be one of: ${Object.keys(STORAGE_REQUIRED).join(", ")}`);
  errors++;
} else if (storageMode === "local" && process.env.VERCEL) {
  console.error("  ✗  STORAGE_MODE=local cannot work on Vercel (no persistent disk) — use blob or s3");
  errors++;
} else if (storageKeys.length === 0) {
  console.log("  ✓  Local disk — mount ./uploads as a volume (docker-compose.yml does)");
} else {
  for (const key of storageKeys) check(key, process.env[key]);
}

console.log("\n── Shared stores ──────────────────────────────");
if (process.env.UPSTASH_REDIS_URL || (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)) {
  console.log("  ✓  Redis configured (rate limits and live updates are shared)");
} else if (process.env.VERCEL) {
  console.warn("  !  No Redis: on Vercel, rate limits and live chat do not work across instances (recommended)");
  warnings++;
} else {
  console.log("  ✓  No Redis: fine on a single server");
}

console.log("\n──────────────────────────────────────────────");
if (errors === 0) {
  console.log(`  ✅  Ready to deploy${warnings ? ` (${warnings} recommendation${warnings === 1 ? "" : "s"} above)` : ""}\n`);
  process.exit(0);
} else {
  console.error(`  ❌  ${errors} error(s) — fix before deploying\n`);
  process.exit(1);
}
