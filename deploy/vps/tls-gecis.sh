#!/usr/bin/env bash
# ringo.bireyiletisim.com sertifikası: acme.sh (webroot, Caddy üzerinden) alır/yeniler; Caddy dosyadan okur.
# Caddy hiçbir an sertifikasız kalmaz: yeni sertifika gelmezse eskisi kullanılmaya devam eder.
#  - Geçiş modu (ilk kurulumda DNS-01 manuel sertifika varken): Let's Encrypt alan adını VPS'te görünce
#    webroot ile yeni sertifika alır (sonraki yenilemeler otomatik olur) ve kendi 20 dk cron'unu günlüğe çevirir.
#  - Günlük mod: acme.sh --cron (gerekirse yeniler); sertifika değiştiyse Caddy'yi yeniden yükler.
set -u
cd /opt/ringo
LOG=/opt/ringo/tls.log
ALAN=ringo.bireyiletisim.com
CER=/opt/ringo/acme/${ALAN}_ecc/fullchain.cer
ACME="docker run --rm -v /opt/ringo/acme:/acme.sh -v /opt/ringo/acme-web:/webroot neilpang/acme.sh"
once=$(stat -c %Y "$CER" 2>/dev/null || echo 0)

if grep -q 'Le_Webroot=.*dns' "/opt/ringo/acme/${ALAN}_ecc/${ALAN}.conf" 2>/dev/null; then
  # Geçiş modu: manuel DNS sertifikasından webroot'a geç
  if $ACME --issue -d "$ALAN" -w /webroot --server letsencrypt --keylength ec-256 --force >/tmp/tls.log 2>&1; then
    echo "$(date -Is) webroot sertifikası alındı (otomatik yenileme açık)" >>"$LOG"
    (crontab -l | grep -v tls-gecis.sh; echo "17 4 * * * /opt/ringo/tls-gecis.sh") | crontab -
  else
    echo "$(date -Is) LE hâlâ eski kaydı görüyor: $(grep -o 'Verification error details: [0-9.]*' /tmp/tls.log | head -1)" >>"$LOG"
  fi
else
  $ACME --cron >/tmp/tls.log 2>&1 || echo "$(date -Is) acme.sh --cron hata: $(tail -2 /tmp/tls.log | tr '\n' ' ')" >>"$LOG"
fi

if grep -q "acme.sh --cron hata" <(tail -1 "$LOG" 2>/dev/null) && [ "$(date -r "$LOG" +%F)" = "$(date +%F)" ]; then
  /opt/ringo/uyari.sh "Ringo: sertifika yenileme hatası" "acme.sh yenileme komutu hata verdi. Ayrıntı: /opt/ringo/tls.log
$(tail -3 "$LOG")"
fi

sonra=$(stat -c %Y "$CER" 2>/dev/null || echo 0)
if [ "$sonra" != "$once" ]; then
  chmod -R a+rX /opt/ringo/acme
  docker compose restart caddy >/dev/null 2>&1
  sleep 5
  code=$(curl -s -o /dev/null -w '%{http_code}' --resolve "$ALAN:443:127.0.0.1" "https://$ALAN/giris")
  echo "$(date -Is) sertifika yenilendi, Caddy yeniden başladı, giris=$code, $(openssl x509 -in "$CER" -noout -enddate)" >>"$LOG"
fi

# Bitime 20 günden az kaldıysa mail at (her gün tekrarlar, yenilenene kadar).
if ! openssl x509 -in "$CER" -noout -checkend $((20*86400)) >/dev/null 2>&1; then
  /opt/ringo/uyari.sh "Ringo: HTTPS sertifikası 20 günden az kaldı" "ringo.bireyiletisim.com sertifikası yenilenmedi. Bitiş: $(openssl x509 -in "$CER" -noout -enddate | cut -d= -f2)
Otomatik yenileme çalışmıyor olabilir. Kontrol: /opt/ringo/tls.log, /opt/ringo/tls-gecis.sh
Son log:
$(tail -5 "$LOG" 2>/dev/null)"
  echo "$(date -Is) uyarı maili gönderildi (bitime <20 gün)" >>"$LOG"
fi