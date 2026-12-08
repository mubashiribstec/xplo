# Xplosale

Pakistan's trust-first multi-vertical marketplace — real estate listings, jobs, shops, and professional networking.

## About

Pakistan's trust-first multi-vertical marketplace — real estate listings,
jobs, shops, and professional networking. Listings and contact only —
Xplosale does not handle payments.

- **Marketplace** (`/m`) — property, vehicle, and goods listings with FBR
  valuation guidance. Buyers and sellers meet, inspect and pay each other
  directly; Xplosale takes no payment and holds no money.
- **Jobs** (`/jobs`) — job postings, an ATS-style application/hiring
  pipeline, and company profiles for employers.
- **Shops** (`/shops`) — storefronts for partners and sellers to list
  products and get messages from customers.

Trust and safety features run across all verticals: CNIC-based identity
verification, reviews tied to real conversations, a report button on
every listing, a partner program for verified businesses, and an admin moderation suite (listing
review queue, user/partner management, audit log, reports, and bulk
actions).

## Verticals

- **Marketplace** `/m` — property listings with FBR valuation and offer flow
- **Jobs** `/jobs` — job postings, applications, company profiles
- **Shops** `/shops` — partner/seller storefronts and products; customers message the shop


## Stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind v4
- Prisma 7 + PostgreSQL via `@prisma/adapter-pg` (`src/lib/prisma.ts`)
- Auth.js / NextAuth v5 — Google sign-in; admins use username + password and a
  TOTP authenticator app
- Redis, optional on one server (rate limits, live chat fan-out, caches)
- Uploads: local disk, Vercel Blob, or Supabase Storage / any S3 (`src/core/adapters/storage.ts`)
- `sharp` for images → WebP, `next-intl` (English + Urdu, RTL), PWA

## Deploying

Two supported targets, each with a step-by-step guide:

| | Guide | Database | Uploads |
|---|---|---|---|
| **Your own server** | [docs/deploy-docker.md](docs/deploy-docker.md) | bundled Postgres container | server disk (volume) |
| **Vercel** | [docs/deploy-vercel.md](docs/deploy-vercel.md) | Supabase, Neon or Vercel Postgres | Supabase Storage or Vercel Blob |

`pnpm validate:env` checks an environment before you deploy.

## Local development

Prerequisites: Node.js 22, pnpm 10, PostgreSQL 16 (Redis optional).

```bash
pnpm install
cp .env.example .env      # point DATABASE_URL/DIRECT_URL at your local Postgres,
                          # set NEXTAUTH_URL=http://localhost:3000
pnpm db:deploy            # migrations + reference data
pnpm prisma:seed          # optional demo users and listings (never in production)
pnpm dev
```

Checks: `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, and
`pnpm exec playwright test` (needs `TEST_DATABASE_URL`; see `e2e/global-setup.ts`).
CI runs all of them on every push (`.github/workflows/ci.yml`).

## Database and migrations

Every schema change is a migration in `prisma/migrations/`:

```bash
pnpm prisma:migrate        # create a migration while developing (prisma migrate dev)
pnpm db:deploy             # apply migrations + reference data (Docker does this on start)
```

`prisma migrate dev` will offer to drop six search indexes
(`idx_*_search`, `idx_*_trgm`): they are GIN/trigram indexes Prisma cannot
describe, owned by `20261122200100_search_infra`. Delete those `DROP INDEX`
lines from any generated migration.

**Existing database built with `prisma db push`** (how production used to be
deployed): back it up, then run `pnpm db:baseline` once. It brings the schema
up to date, restores the search indexes and records every migration as
applied; from then on `pnpm db:deploy` is the way.

## Scheduled maintenance

`/api/cron/daily` runs every job in `src/core/maintenance/jobs.ts` (expire
listings and invites; expiry reminders; saved-search digests;
job recommendations). Vercel Cron calls it (`vercel.json`); on Docker the
`cron` container does. Both authenticate with `CRON_SECRET`.

## Monitoring

Logs are JSON lines on stdout (`docker compose logs`, Vercel → Logs); Docker
also keeps rotated files. Every server and browser error is grouped in
**Admin → Errors**. Set `ALERT_WEBHOOK_URL` to a Slack, Discord or Teams
incoming webhook to get server errors in a chat (each at most once per 30 min).

## Admin two-factor sign-in

Every admin passes a TOTP code (any authenticator app) after signing in, and
again every 12 hours. Until they do, their session counts as an ordinary user
everywhere in the app (`src/core/auth/session-user.ts`), and `/admin/*` sends
them to `/admin/2fa`, which enrols them on first use.

An admin who loses their authenticator is reset by the super admin:
`PATCH /api/admin/users/<id>` with `{ "resetTwoFactor": true }`. That clears
the enrolment and ends their sessions; they enrol again at next sign-in.
Only the super admin can change roles.
