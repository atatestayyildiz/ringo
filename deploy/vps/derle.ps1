param([Parameter(Mandatory)][string]$EnvFile)
# Ringo imajını yerelde derler. NEXT_PUBLIC_* değerleri sunucu .env dosyasından okunur.
$ErrorActionPreference = 'Stop'
$vals = @{}
foreach ($line in [IO.File]::ReadAllLines($EnvFile)) {
  $line = $line.TrimStart([char]0xFEFF)
  $i = $line.IndexOf('=')
  if ($i -gt 0) { $vals[$line.Substring(0, $i).Trim()] = $line.Substring($i + 1).Trim().Trim('"') }
}
foreach ($k in 'NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','NEXT_PUBLIC_VAPID_PUBLIC_KEY') {
  if (-not $vals[$k]) { throw "$k eksik" }
}
Set-Location (Join-Path $PSScriptRoot '..\..')
$ErrorActionPreference = 'Continue'  # PS 5.1: docker'ın stderr ilerleme çıktısı hata sayılmasın
docker build --platform linux/amd64 -t ringo-app:latest `
  --build-arg "NEXT_PUBLIC_SUPABASE_URL=$($vals['NEXT_PUBLIC_SUPABASE_URL'])" `
  --build-arg "NEXT_PUBLIC_SUPABASE_ANON_KEY=$($vals['NEXT_PUBLIC_SUPABASE_ANON_KEY'])" `
  --build-arg "NEXT_PUBLIC_VAPID_PUBLIC_KEY=$($vals['NEXT_PUBLIC_VAPID_PUBLIC_KEY'])" .
if ($LASTEXITCODE -ne 0) { throw "docker build başarısız" }
