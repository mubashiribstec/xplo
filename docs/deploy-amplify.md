# Deploying on AWS Amplify Hosting

The test site (https://xplo.amplify.app) runs on Amplify Hosting with a
Supabase database. Amplify builds every push to `main`.

## Build

`amplify.yml` in the repository is the build spec, and it overrides the build
settings saved in the Amplify console. It installs with pnpm and copies the
app's environment variables into `.env.production` so server code can read
them at runtime (Amplify only exposes console variables to the build).

## Environment variables (Amplify console → Hosting → Environment variables)

Required:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase **Transaction pooler** URL (port 6543) + `?pgbouncer=true` |
| `DIRECT_URL` | Supabase **Session pooler** URL (port 5432) — used by migrations |
| `NEXTAUTH_SECRET` | `openssl rand -base64 32` |
| `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL` | `https://xplo.amplify.app` (or the real domain later) |
| `CNIC_HASH_SALT` | `openssl rand -base64 32` — never change it once users exist |

Strongly recommended:

| Variable | Why |
|---|---|
| `ADMIN_TOTP_KEY` | Encrypts admin authenticator secrets (`openssl rand -base64 32`). Without it a key is derived from `NEXTAUTH_SECRET`, so rotating that secret would reset every admin's 2FA. |
| `STORAGE_MODE=s3`, `NEXT_PUBLIC_STORAGE_MODE=s3`, `SUPABASE_S3_*` | Amplify has no permanent disk, so uploads must go to Supabase Storage. |
| `STORAGE_SIGNING_SECRET` | Signs private file links (`openssl rand -base64 32`). |
| `TRUSTED_IP_HEADER` | The header that carries the visitor's IP, for rate limits. Check a request's headers once and set it (e.g. `x-forwarded-for` is not safe on its own). |
| `CRON_SECRET` | For the daily maintenance call (see below). |

Optional sign-in methods:

- Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Google Cloud → APIs &
  Services → Credentials → OAuth client, redirect URI
  `https://<domain>/api/auth/callback/google`).
- Email link: `RESEND_API_KEY` + `EMAIL_FROM` (a verified sender), or
  `EMAIL_SERVER` (SMTP URL) + `EMAIL_FROM`.

## Database

From your computer, with `DATABASE_URL` and `DIRECT_URL` set to the Supabase
values:

```bash
pnpm db:deploy        # migrations + reference data (regions, plans)
pnpm prisma:seed      # demo data — test sites only
pnpm db:wipe-demo     # shows what the demo wipe would delete; add --yes to delete
```

## Daily maintenance

Amplify has no cron. Call `https://<domain>/api/cron/daily` once a day with the
header `Authorization: Bearer <CRON_SECRET>` — e.g. from an Amazon EventBridge
Scheduler HTTP target, or any uptime/cron service.

## Check

`https://<domain>/api/healthcheck` → `{"status":"ok"}`.
