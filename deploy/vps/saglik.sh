#!/usr/bin/env bash
# Sunucuda Ringo sağlık denetimi: cron sırrıyla kuru (dry) bildirim çağrısı Supabase bağlantısını sınar.
set -u
cd /opt/ringo
S=$(grep '^CRON_SECRET=' .env | cut -d= -f2- | tr -d '"\r')
HOST=${1:-srv2231524.hstgr.cloud}
code=$(curl -s -o /tmp/ringo-saglik.json -w '%{http_code}' -H "Authorization: Bearer $S" "https://$HOST/api/cron/notify?dry=1")
echo "notify dry=1 -> $code"
head -c 300 /tmp/ringo-saglik.json; echo
docker compose ps --format '{{.Name}} {{.Status}}'
