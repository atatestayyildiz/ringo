param(
  [string]$Sunucu = 'root@179.198.214.186',
  [string]$Anahtar = "$env:USERPROFILE\.ssh\ringo_vps_ed25519",
  [string]$EnvFile  # verilirse sunucudaki /opt/ringo/.env bununla değiştirilir
)
# Yerelde derlenmiş ringo-app:latest imajını VPS'e taşır ve compose'u yeniden başlatır.
# Önce: deploy\vps\derle.ps1 -EnvFile <sunucu.env>
$ErrorActionPreference = 'Continue'  # PS 5.1: yerel komutların stderr'i hata sayılmasın; çıkış kodları elle denetlenir
$ssh = @('-i', $Anahtar, '-o', 'ConnectTimeout=20')
$tmp = Join-Path $env:TEMP 'ringo-app.tar'

docker save ringo-app:latest -o $tmp
if ($LASTEXITCODE -ne 0) { throw 'docker save başarısız' }
scp @ssh $tmp "${Sunucu}:/opt/ringo/ringo-app.tar"
scp @ssh (Join-Path $PSScriptRoot 'compose.yml') (Join-Path $PSScriptRoot 'Caddyfile') "${Sunucu}:/opt/ringo/"
if ($EnvFile) { scp @ssh $EnvFile "${Sunucu}:/opt/ringo/.env" }
Remove-Item $tmp -Force

ssh @ssh $Sunucu @'
set -e
cd /opt/ringo
chmod 600 .env
sed -i 's/\r$//' .env compose.yml Caddyfile
docker load -i ringo-app.tar && rm -f ringo-app.tar
docker compose up -d --wait --wait-timeout 120
docker image prune -f >/dev/null
docker compose ps
'@
if ($LASTEXITCODE -ne 0) { throw 'sunucuda başlatma başarısız' }
