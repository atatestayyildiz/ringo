#!/usr/bin/env bash
# Meta webhook doğrulama uç noktasını sınar (hub.challenge geri dönmeli).
cd /opt/ringo
V=$(grep '^META_VERIFY_TOKEN=' .env | cut -d= -f2- | tr -d '"\r')
HOST=${1:-srv2231524.hstgr.cloud}
echo "webhook verify -> $(curl -s "https://$HOST/api/meta/webhook?hub.mode=subscribe&hub.verify_token=$V&hub.challenge=4242")"
echo "imzasız POST -> $(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "https://$HOST/api/meta/webhook")"
