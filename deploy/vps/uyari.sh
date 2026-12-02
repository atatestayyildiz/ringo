#!/usr/bin/env bash
# Kullanım: uyari.sh "<konu>" "<metin>"  — /opt/ringo/.uyari.env'deki Gmail SMTP ile UYARI_ALICI'ya mail atar.
set -u
. /opt/ringo/.uyari.env   # SMTP_USER, SMTP_PASS, UYARI_ALICI
KONU="$1"; METIN="$2"
curl -s --ssl-reqd --url "smtps://smtp.gmail.com:465" --user "$SMTP_USER:$SMTP_PASS" \
  --mail-from "$SMTP_USER" --mail-rcpt "$UYARI_ALICI" -T - <<EOF
From: Ringo Sunucu <$SMTP_USER>
To: $UYARI_ALICI
Subject: =?UTF-8?B?$(printf '%s' "$KONU" | base64 -w0)?=
Content-Type: text/plain; charset=UTF-8

$METIN

Sunucu: srv2231524.hstgr.cloud (179.198.214.186)
Zaman: $(date -Is)
EOF
