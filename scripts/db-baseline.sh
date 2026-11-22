#!/usr/bin/env bash
# ── One-off: move a database built with `prisma db push` onto migrations ────────
#
# Production was maintained with `prisma db push`, so it has the tables but no
# migration history, and `prisma migrate deploy` would try to create everything
# again. Run this ONCE against that database (with DATABASE_URL / DIRECT_URL
# pointing at it); afterwards `pnpm db:deploy` (migrate deploy) is the way.
#
#   1. `prisma db push` brings the schema to this commit. It stops and asks if
#      a change would lose data — read what it says before saying yes.
#   2. The search migration's indexes and triggers (db push drops them).
#   3. Every migration folder is recorded as already applied.
#
# Back up first (Supabase: Database → Backups). Safe to re-run.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "### 1/3  prisma db push (current schema)"
pnpm exec prisma db push

echo "### 2/3  search infrastructure"
pnpm exec prisma db execute --file prisma/migrations/20261122200100_search_infra/migration.sql

echo "### 3/3  recording migrations as applied"
for dir in prisma/migrations/*/; do
  name="$(basename "$dir")"
  if out="$(pnpm exec prisma migrate resolve --applied "$name" 2>&1)"; then
    echo "  applied: $name"
  elif grep -q "already recorded as applied" <<<"$out"; then
    echo "  already: $name"
  else
    echo "$out" >&2
    exit 1
  fi
done

pnpm exec prisma migrate status
echo "Done. From now on deploy schema changes with: pnpm db:deploy"
