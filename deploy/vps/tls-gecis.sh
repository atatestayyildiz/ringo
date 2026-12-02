#!/usr/bin/env bash
# Geçici (DNS-01) sertifikadan Caddy'nin otomatik sertifikasına geçiş. Cron ile 20 dk'da bir çalışır.
# Let's Encrypt (staging) alan adını VPS'te görünce Caddyfile'daki "tls" satırını siler, Caddy'yi yeniden başlatır,
# geçerli sertifika gelmezse eski Caddyfile'a döner. Başarıda kendi cron kaydını kaldırır.
set -u
cd /opt/ringo
LOG=/opt/ringo/tls-gecis.log
ALAN=ringo.bireyiletisim.com
grep -q '^\s*tls /acme' Caddyfile || { echo "$(date -Is) tls satırı yok, cron kaldırılıyor" >>"$LOG"; crontab -l | grep -v tls-gecis.sh | crontab -; exit 0; }

if ! docker run --rm -v /opt/ringo/acme-test:/acme.sh -v /opt/ringo/acme-web:/webroot neilpang/acme.sh \
  --issue -d "$ALAN" -w /webroot --server letsencrypt_test --keylength ec-256 --force >/tmp/tls-test.log 2>&1; then
  echo "$(date -Is) LE hâlâ eski kaydı görüyor: $(grep -o 'Verification error details: [0-9.]*' /tmp/tls-test.log | head -1)" >>"$LOG"
  exit 0
fi

cp Caddyfile Caddyfile.tls-yedek
sed -i '/^\s*tls \/acme/d' Caddyfile
docker compose restart caddy >/dev/null 2>&1
for i in $(seq 1 30); do
  sleep 5
  if curl -sf -o /dev/null --resolve "$ALAN:443:127.0.0.1" "https://$ALAN/giris"; then
    issuer=$(echo | openssl s_client -connect 127.0.0.1:443 -servername "$ALAN" 2>/dev/null | openssl x509 -noout -issuer 2>/dev/null)
    echo "$(date -Is) GEÇİŞ TAMAM: Caddy otomatik sertifika ($issuer)" >>"$LOG"
    crontab -l | grep -v tls-gecis.sh | crontab -
    exit 0
  fi
done
cp Caddyfile.tls-yedek Caddyfile
docker compose restart caddy >/dev/null 2>&1
echo "$(date -Is) Caddy sertifika alamadı, geçici sertifikaya geri dönüldü" >>"$LOG"
