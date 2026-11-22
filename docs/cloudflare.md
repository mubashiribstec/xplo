# Deploying Xplosale to Cloudflare Workers

The app runs on Cloudflare Workers through the OpenNext adapter
(`@opennextjs/cloudflare`). Supabase stays the database; uploads go to
Cloudflare R2; a daily cron runs the maintenance endpoints.

| Piece | Cloudflare product | Config |
|---|---|---|
| App (Next.js) | Workers (free plan) | `wrangler.jsonc`, `open-next.config.ts`, `cloudflare-worker.ts` |
| Database connection | Hyperdrive → Supabase | `hyperdrive` binding `HYPERDRIVE` |
| Uploads | R2 bucket `xplosale-uploads` | `r2_buckets` binding `UPLOADS`, `STORAGE_MODE=r2` |
| Daily maintenance | Cron trigger (03:17 UTC) | `triggers.crons` → `cloudflare-worker.ts` |

> **Free plan limit:** Workers Free allows 10 ms of CPU per request. Heavy
> pages can occasionally fail with *Error 1102*. Workers Paid (~$5/month)
> raises this to 30 s if that happens often.

## One-time setup (dashboard)

### 1. R2 bucket
**R2 Object Storage → Create bucket** → name it **`xplosale-uploads`**
(location: Automatic). Cloudflare may ask for a payment method to enable R2,
even though use within the free tier isn't charged.

### 2. Hyperdrive (database connection)
**Storage & Databases → Hyperdrive → Create configuration**

- Name: `xplosale-db`
- Connection: use the Supabase **session pooler** (port **5432**):
  - Host: `aws-1-ap-south-1.pooler.supabase.com` — if Cloudflare reports
    *"Tenant or user not found"*, use `aws-0-ap-south-1.pooler.supabase.com`
  - Port: `5432`, Database: `postgres`
  - User: `prisma.cuqujgiltgaxbduxetpk`
  - Password: the `prisma` database password
- Caching: leave **on**.

Copy the configuration **ID** and put it in `wrangler.jsonc` in place of
`REPLACE_WITH_HYPERDRIVE_ID` (or send it to whoever maintains the repo).

### 3. Worker from GitHub
**Workers & Pages → Create → Import a repository** → `mubashiribstec/xplosale`, branch `main`.

- Project name: **`xplosale`** (must match `"name"` in `wrangler.jsonc`)
- Build command: **`pnpm cf:build`**
- Deploy command: **`pnpm cf:deploy`**
- No build variables are needed — the build uses inert placeholders
  (`src/lib/env.ts`); real values are read at runtime.

### 4. Runtime secrets
**Worker → Settings → Variables and Secrets** → add as *Secret*:

| Name | Value |
|---|---|
| `DATABASE_URL` | `postgresql://prisma.cuqujgiltgaxbduxetpk:<password>@<pooler host>:6543/postgres` (fallback only; queries go through Hyperdrive) |
| `NEXTAUTH_SECRET` | random string, 32+ characters |
| `CNIC_HASH_SALT` | random string, 32+ characters |
| `ADMIN_BOOTSTRAP_TOKEN` | random string (remove after the first admin exists) |
| `CRON_SECRET` | random string, 16+ characters (used by the daily cron; `RECOMMENDATION_CRON_SECRET` still works) |
| `ADMIN_TOTP_KEY` | random string, 32+ characters (encrypts admin 2FA secrets) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash REST endpoint — **needed on Workers** for rate limits that hold across isolates |
| `BILLING_WEBHOOK_SECRET` | random string, 32+ characters (only once a real payment provider is configured) |
| `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL` | the Worker URL, e.g. `https://xplosale.<your-subdomain>.workers.dev` |

Non-secret settings (`STORAGE_MODE`, `PAYMENT_PROVIDER`, …) are in
`wrangler.jsonc` → `vars`.

### 5. Deploy
Push to `main` (or **Deployments → Retry/Deploy**). Then open
`/api/healthcheck` on the Worker URL — `{"status":"ok"}` means the database
connection works.

## Local preview in the Workers runtime

```bash
pnpm cf:build
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="postgresql://user:pass@localhost:5432/db" \
  npx wrangler dev
```

Put runtime secrets for local runs in `.dev.vars` (git-ignored).

## How the app adapts on Cloudflare

- **Database:** `src/lib/prisma.ts` creates one Prisma client per request
  (Workers can't reuse sockets across requests) using Hyperdrive's connection
  string. Prisma's Workers build imports its query-compiler WASM as a module
  (`next.config.ts` keeps `@prisma/client` external for Cloudflare builds).
- **Images:** `sharp` can't run on Workers, so uploads keep their original
  JPEG/PNG/WebP; EXIF/XMP (incl. GPS) is stripped and dimensions are read
  from the header (`src/core/media/pipeline.ts`). File types are sniffed from
  bytes when served.
- **Next image optimizer:** disabled for Cloudflare builds (`images.unoptimized`).
- **Redis:** optional; without it rate limits/caches are per-isolate and chat
  uses its polling fallback.
