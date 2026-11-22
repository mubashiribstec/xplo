# Xplosale

Pakistan's trust-first multi-vertical marketplace — real estate listings, jobs, shops, and professional networking.

## About

Xplosale is a multi-vertical platform built around verified, trustworthy
transactions:

- **Marketplace** (`/m`) — property, vehicle, and goods listings with
  48-hour reservations, dispute mediation and FBR valuation guidance.
  Xplosale does not hold buyers' money: there is no licensed payment partner
  yet, so nothing in the product may call this escrow.
- **Jobs** (`/jobs`) — job postings, an ATS-style application/hiring
  pipeline, and company profiles for employers.
- **Shops** (`/shops`) — storefronts for partners and sellers to list
  products and manage orders.

Trust and safety features run across all verticals: CNIC-based identity
verification, listing reservations with dispute mediation, a partner
program for verified businesses, and an admin moderation suite (listing
review queue, user/partner management, audit log, reports, and bulk
actions).

## Verticals

- **Marketplace** `/m` — property listings with FBR valuation, offer flow, reservations
- **Jobs** `/jobs` — job postings, applications, company profiles
- **Shops** `/shops` — partner/seller storefronts, products, and orders


## Stack

- Next.js 16 (App Router, standalone output)
- Prisma 7 + PostgreSQL via the `@prisma/adapter-pg` driver adapter
  (`src/lib/prisma.ts`) — `DATABASE_URL`/`DIRECT_URL` must be standard
  `postgresql://` connection strings
- NextAuth v5 (Google sign-in; admin username/password plus TOTP two-factor)
- Upstash Redis, optional (rate limiting, pub/sub) — on Cloudflare Workers use
  its REST API (`UPSTASH_REDIS_REST_URL`/`_TOKEN`)
- Supabase S3 (object storage) or local filesystem
- `sharp` for image processing → WebP
- `next-intl` v4 (English + Urdu, RTL)
- PWA (service worker, installable)

## Local Development

### Prerequisites
- Node.js 22+, pnpm 9+
- PostgreSQL 16 and Redis 7 (or use Docker Compose)

### Setup

```bash
# 1. Install dependencies
pnpm install

# 2. Copy env and fill in values
cp .env.example .env
# Edit .env — set STORAGE_MODE=local for local dev

# 3. Start infrastructure (if using Docker)
docker compose up postgres redis -d

# 4. Run migrations and seed
pnpm prisma:migrate
pnpm prisma:seed

# 5. Start dev server
pnpm dev
```

The bundled `postgres` service in `docker-compose.yml` is configured via
`POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` (defaults:
`xplosale` / `xplosale2024` / `xplosale`, see `.env.example`). If you
override these, update `DATABASE_URL`/`DIRECT_URL` to match
(`postgresql://<user>:<password>@postgres:5432/<db>`).

### Environment

```bash
# Validate all required env vars
pnpm validate:env

# Run healthcheck (requires running services)
pnpm healthcheck
```

## Production (Docker)

```bash
# Build image
pnpm docker:build

# Run with env file
pnpm docker:run
```

Or use Docker Compose:
```bash
docker compose up
```

## Database

```bash
pnpm prisma:migrate    # run pending migrations
pnpm prisma:seed       # seed demo data
pnpm prisma:studio     # open Prisma Studio
```

## Environment Variables

See `.env.example` for all required variables with documentation.

Key vars:
| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | ✓ | PostgreSQL connection (pooler for runtime) |
| `DIRECT_URL` | ✓ | PostgreSQL direct connection (for migrations) |
| `NEXTAUTH_SECRET` | ✓ | ≥32 char secret for NextAuth JWT |
| `UPSTASH_REDIS_URL` | — | Redis URL (`redis://` local or `rediss://` Upstash); not usable on Workers |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | Workers | Shared rate-limit store on Cloudflare |
| `CRON_SECRET` | ✓ | ≥16 chars, sent by the daily maintenance cron as `x-cron-secret` |
| `ADMIN_TOTP_KEY` | ✓ | ≥32 chars, encrypts admin two-factor secrets |
| `PAYMENT_MOCK` | — | `true` only for local development; ignored in production |
| `CNIC_HASH_SALT` | ✓ | ≥32 char salt for CNIC hashing |
| `STORAGE_MODE` | — | `local` (default dev) or `s3` (production) |
| `SUPABASE_S3_*` | S3 only | S3 credentials for Supabase storage |

## Admin two-factor sign-in

Every admin passes a TOTP code (any authenticator app) after signing in, and
again every 12 hours. Until they do, their session counts as an ordinary user
everywhere in the app (`src/core/auth/session-user.ts`), and `/admin/*` sends
them to `/admin/2fa`, which enrols them on first use.

An admin who loses their authenticator is reset by the super admin:
`PATCH /api/admin/users/<id>` with `{ "resetTwoFactor": true }`. That clears
the enrolment and ends their sessions; they enrol again at next sign-in.
Only the super admin can change roles.

## Deploying schema changes

Production was built with `prisma db push`, so it has no migration history:
keep using `pnpm db:deploy`. The files in `prisma/migrations/` record each
change; switching production to `prisma migrate deploy` needs a one-off
baseline first.

