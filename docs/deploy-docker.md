# Deploying on your own server (Docker)

Everything runs on one machine: Postgres, Redis, the app, nginx with a free
Let's Encrypt certificate, and a small scheduler for the daily maintenance.

## What you need

- A Linux server (Ubuntu 22.04+ works) with 2 GB RAM or more and ports 80/443 open.
- A domain name with an **A record** pointing at the server, e.g. `app.your-domain.com`.
- Git access to this repository.

## First deploy

```bash
git clone https://github.com/<you>/xplosale.git && cd xplosale
cp .env.example .env
nano .env
```

In `.env`, set at least:

| Variable | Value |
|---|---|
| `DOMAIN` | your hostname, e.g. `app.your-domain.com` |
| `LETSENCRYPT_EMAIL` | where certificate expiry notices go |
| `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL` | `https://` + your hostname |
| `POSTGRES_PASSWORD` | `openssl rand -hex 32` — and put the same value into `DATABASE_URL` and `DIRECT_URL` |
| `NEXTAUTH_SECRET`, `CNIC_HASH_SALT`, `ADMIN_TOTP_KEY`, `STORAGE_SIGNING_SECRET` | `openssl rand -base64 32` each |
| `CRON_SECRET`, `ADMIN_BOOTSTRAP_TOKEN` | `openssl rand -hex 32` each |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for Google sign-in |

Leave `STORAGE_MODE` alone — `docker-compose.yml` sets `local`, and uploads
live on the `uploads_data` volume.

Then:

```bash
bash deploy.sh
```

It installs Docker if needed, builds the images, applies the database
migrations, starts everything and gets the certificate. Open
`https://<DOMAIN>/api/healthcheck` — `{"status":"ok"}` means it works.

### Create the first admin

```bash
curl -X POST https://<DOMAIN>/api/admin/bootstrap \
  -H "x-bootstrap-token: <ADMIN_BOOTSTRAP_TOKEN>" \
  -H "content-type: application/json" \
  -d '{"username":"admin","password":"<a long password>"}'
```

Remove `ADMIN_BOOTSTRAP_TOKEN` from `.env` afterwards. Sign in at
`/admin/login`; you will be asked to set up an authenticator app.

## Updating

```bash
./update.sh          # pulls main, rebuilds the app, applies new migrations
```

## What runs where

| Service | Job |
|---|---|
| `postgres`, `redis` | data; volumes `postgres_data`, `redis_data` |
| `migrate` | `prisma migrate deploy` + reference data, before the app starts |
| `app` | the site, on the internal network only |
| `nginx`, `certbot` | HTTPS for `DOMAIN`, automatic renewal |
| `cron` | calls `/api/cron/daily` at 03:17 UTC (expiries, reminders, digests, recommendations) |
| `adminer` | database UI, **off by default** — `docker compose --profile tools up -d adminer`, then `ssh -L 8080:localhost:8080 <server>` and open http://localhost:8080 |

## Logs and monitoring

- `docker compose logs -f app` — JSON lines.
- Rotated files in the `logs_data` volume (`LOG_RETENTION_DAYS`, `LOG_MAX_DIR_MB`).
- **Admin → Errors** groups every error with a count.
- Set `ALERT_WEBHOOK_URL` (Slack, Discord or Teams incoming webhook) to get server errors in a chat.

## Backups

The database is the `postgres_data` volume. A nightly dump is enough to start:

```bash
docker compose exec -T postgres pg_dump -U xplosale xplosale | gzip > backup-$(date +%F).sql.gz
```

Copy the dumps and the `uploads_data` volume off the server.

## Moving an existing database built with `db push`

Earlier versions deployed with `prisma db push`. Before the first deploy of
this version against such a database, back it up and run once:

```bash
docker compose run --rm migrate sh -c "bash scripts/db-baseline.sh"
```
