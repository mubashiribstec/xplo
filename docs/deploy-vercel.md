# Deploying on Vercel

Vercel runs the app; the database and file storage are separate services.
Two combinations are supported:

| | Database | Uploads (`STORAGE_MODE`) |
|---|---|---|
| **A** | Supabase Postgres | Supabase Storage (`s3`) |
| **B** | Neon / Vercel Postgres, or Supabase | Vercel Blob (`blob`) |

Vercel has no permanent disk, so `STORAGE_MODE=local` is refused there.

## 1. Database

**Supabase:** create a project, then **Connect** → copy:
- the **Transaction pooler** string (port 6543) → `DATABASE_URL` (add `?pgbouncer=true`)
- the **Session pooler** string (port 5432) → `DIRECT_URL`

**Neon / Vercel Postgres:** the pooled URL → `DATABASE_URL`, the unpooled
URL → `DIRECT_URL`.

Create the tables from your computer (or CI), with those two values set:

```bash
pnpm install
DATABASE_URL="…" DIRECT_URL="…" pnpm db:deploy
```

Already have a production database that was built with `prisma db push`?
Back it up, then run `pnpm db:baseline` once instead (see the README).

## 2. File storage

**Option A — Supabase Storage:** Storage → create two buckets,
`xplosale-public` (**public**) and `xplosale-private` (**private**). Storage →
S3 Connection → create an access key. Set `STORAGE_MODE=s3`,
`NEXT_PUBLIC_STORAGE_MODE=s3` and the `SUPABASE_S3_*` variables.

**Option B — Vercel Blob:** Project → Storage → Create → **Blob**, access
**Private**, connect it to the project. Vercel adds `BLOB_READ_WRITE_TOKEN`.
Set `STORAGE_MODE=blob` and `NEXT_PUBLIC_STORAGE_MODE=blob`. Every file —
public images included — is served through the app, so private documents are
never reachable by URL.

## 3. Redis

Project → Storage → Marketplace → **Upstash Redis** → connect. Set
`UPSTASH_REDIS_URL` (the `rediss://` URL) and/or `UPSTASH_REDIS_REST_URL` +
`UPSTASH_REDIS_REST_TOKEN`. Without Redis, rate limits and live chat only work
within one function instance.

## 4. Project

**Add New → Project → import the repository.** Vercel detects Next.js and pnpm;
no build settings to change. Under **Settings → Environment Variables** add
everything from `.env.example` except the "Docker only" block:

- `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL` — your Vercel or custom domain
- `DATABASE_URL`, `DIRECT_URL`
- storage variables from step 2
- Redis variables from step 3
- `NEXTAUTH_SECRET`, `CNIC_HASH_SALT`, `ADMIN_TOTP_KEY`, `STORAGE_SIGNING_SECRET`
- `CRON_SECRET` — Vercel Cron sends it as `Authorization: Bearer …`
- `ADMIN_BOOTSTRAP_TOKEN` (remove after the first admin exists)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`
- optional: `ALERT_WEBHOOK_URL`

Deploy. `vercel.json` schedules `/api/cron/daily` at 03:17 UTC (Vercel Cron).

## 5. Check

- `https://<your-domain>/api/healthcheck` → `{"status":"ok"}`
- Create the first admin (same `curl` as in `docs/deploy-docker.md`), sign in at
  `/admin/login`, set up the authenticator app.

## Logs and monitoring

Vercel → Project → **Logs** (JSON lines), **Admin → Errors** in the app, and
`ALERT_WEBHOOK_URL` for chat alerts.
