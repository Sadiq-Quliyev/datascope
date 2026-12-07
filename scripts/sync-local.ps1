# Elanları bu kompüterdən sinxronlaşdırır (elan saytları GitHub serverlərini bloklayır, ev internetini yox).
# Windows Task Scheduler bu faylı gündə bir neçə dəfə işə salır; nəticə logs\sync-*.log fayllarına yazılır.
#
# Lazımdır: layihə qovluğunda ".env.import" faylı (nümunə: .env.import.example):
#   SUPABASE_URL=...
#   SUPABASE_SERVICE_ROLE_KEY=...
#
# Əl ilə yoxlamaq:  powershell -ExecutionPolicy Bypass -File scripts\sync-local.ps1

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$logs = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null
$log = Join-Path $logs ("sync-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd_HH-mm'))

if (-not (Test-Path (Join-Path $root '.env.import'))) {
  "XƏTA: .env.import faylı yoxdur. .env.import.example-dan surət çıxarıb Supabase açarlarını yazın." | Out-File -Encoding utf8 $log
  exit 1
}

# Node çıxışını UTF-8 kimi oxumaq üçün
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
"Başladı: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Out-File -Encoding utf8 $log
& npm.cmd run sync:local *>&1 | Out-File -Append -Encoding utf8 $log
$code = $LASTEXITCODE
"Bitdi: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), kod $code" | Out-File -Append -Encoding utf8 $log

# Son 30 jurnal saxlanılır, köhnələr silinir
Get-ChildItem $logs -Filter 'sync-*.log' | Sort-Object LastWriteTime -Descending | Select-Object -Skip 30 | Remove-Item -Force -Confirm:$false
exit $code
