#!/bin/sh
# Scheduler for the Docker deployment: once a day (03:17 UTC) it calls the
# app's /api/cron/daily over the internal network, which runs every
# maintenance job (expiries, reminders, digests, recommendations).
set -eu

secret="${CRON_SECRET:-${RECOMMENDATION_CRON_SECRET:-}}"
if [ -z "$secret" ]; then
  echo "[cron] CRON_SECRET is not set in .env — the app will refuse the daily run"
fi

echo "17 3 * * * wget -qO- --header=\"x-cron-secret: $secret\" http://app:3000/api/cron/daily > /proc/1/fd/1 2>&1" > /etc/crontabs/root
echo "[cron] daily maintenance scheduled for 03:17 UTC"
exec crond -f -l 8
