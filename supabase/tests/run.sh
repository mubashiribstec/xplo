#!/usr/bin/env bash
# Runs the app-backend security tests against a throwaway plain Postgres:
# Prisma migrations, a Supabase stand-in, the app backend SQL, then the tests
# (inside a transaction that is rolled back).
#
#   TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/empty_db supabase/tests/run.sh
#
# The database must be empty and disposable. Never point this at Supabase.
set -euo pipefail
cd "$(dirname "$0")/../.."

: "${TEST_DATABASE_URL:?set TEST_DATABASE_URL to an empty, disposable Postgres database}"
case "$TEST_DATABASE_URL" in
  *supabase.co*|*supabase.com*) echo "Refusing to run against Supabase." >&2; exit 1 ;;
esac

PSQL=(psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -q -X)

DATABASE_URL="$TEST_DATABASE_URL" pnpm exec prisma migrate deploy >/dev/null
"${PSQL[@]}" -f supabase/tests/supabase-shim.sql
for f in supabase/migrations/*.sql; do
  "${PSQL[@]}" -f "$f"
  "${PSQL[@]}" -f "$f"   # second run: the migration must be re-runnable
done

out=$( { echo 'begin;'; cat supabase/tests/app_backend.test.sql;
         echo "select case when ok then 'PASS' else 'FAIL' end || '  ' || name || coalesce('  [' || info || ']', '') from t_results order by n;";
         echo 'rollback;'; } | "${PSQL[@]}" -tA)
echo "$out"
pass=$(grep -c '^PASS' <<<"$out" || true)
fail=$(grep -c '^FAIL' <<<"$out" || true)
echo "----"
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ] && [ "$pass" -gt 0 ]
