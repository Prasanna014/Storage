# One-File Local Launcher for MyNAS on Windows
# Starts the full Web UI, Mobile PWA, REST API, Dual-Metadata Mirror,
# Drive Password Lock Vault, Backup Progress Engine, and Local OTP Test Mode.

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot 'backend'
$DistMain = Join-Path $BackendDir 'dist\main.js'
$WebRoot = Join-Path $RepoRoot 'frontend\web'
$DataRoot = if ($env:MYNAS_DATA_ROOT) { $env:MYNAS_DATA_ROOT } else { Join-Path $RepoRoot '.tmp-ui-data' }
$PiMirror = if ($env:MYNAS_LOCAL_METADATA_BACKUP_ROOT) { $env:MYNAS_LOCAL_METADATA_BACKUP_ROOT } else { Join-Path $RepoRoot '.tmp-ui-pi-mirror' }
$Port = if ($env:PORT) { $env:PORT } else { '3100' }

Write-Host ''
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host '  MyNAS - Your Private Cloud (One-Click Windows Launcher)' -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'ERROR: Node.js 22+ is required. Install from https://nodejs.org' -ForegroundColor Red
  exit 1
}

# Build backend automatically if dist\main.js does not exist
if (-not (Test-Path $DistMain)) {
  Write-Host 'Building MyNAS backend...' -ForegroundColor Yellow
  Push-Location $BackendDir
  if (-not (Test-Path 'node_modules')) { npm ci }
  npm run build
  Pop-Location
}

New-Item -ItemType Directory -Force -Path $DataRoot, $PiMirror | Out-Null

# Detect local Wi-Fi / Ethernet LAN IP so iPhone / Android on the same Wi-Fi can connect for testing
$LanIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
  Select-Object -First 1 -ExpandProperty IPAddress)

$env:PORT = $Port
$env:JWT_SECRET = if ($env:JWT_SECRET) { $env:JWT_SECRET } else { 'local-ui-test-secret-at-least-32-characters' }
$env:MYNAS_STORAGE_MASTER_KEY = if ($env:MYNAS_STORAGE_MASTER_KEY) { $env:MYNAS_STORAGE_MASTER_KEY } else { 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' }
$env:MYNAS_DATA_ROOT = $DataRoot
$env:MYNAS_LOCAL_METADATA_BACKUP_ROOT = $PiMirror
$env:MYNAS_INITIAL_ADMIN_USERNAME = if ($env:MYNAS_INITIAL_ADMIN_USERNAME) { $env:MYNAS_INITIAL_ADMIN_USERNAME } else { 'ui-admin' }
$env:MYNAS_INITIAL_ADMIN_PASSWORD = if ($env:MYNAS_INITIAL_ADMIN_PASSWORD) { $env:MYNAS_INITIAL_ADMIN_PASSWORD } else { 'UiTestPassword!123' }
$env:MYNAS_INITIAL_ADMIN_EMAIL = if ($env:MYNAS_INITIAL_ADMIN_EMAIL) { $env:MYNAS_INITIAL_ADMIN_EMAIL } else { 'owner@example.com' }
$env:MYNAS_OTP_DEV_MODE = 'true'
$env:MYNAS_WEB_ROOT = $WebRoot

Write-Host ''
Write-Host "  Computer URL   : http://127.0.0.1:$Port" -ForegroundColor Green
if ($LanIp) {
  Write-Host "  iPhone/WiFi URL: http://${LanIp}:$Port" -ForegroundColor Green
}
Write-Host "  Admin Username : $($env:MYNAS_INITIAL_ADMIN_USERNAME)  (or $($env:MYNAS_INITIAL_ADMIN_EMAIL) for OTP)" -ForegroundColor White
Write-Host "  Admin Password : $($env:MYNAS_INITIAL_ADMIN_PASSWORD)" -ForegroundColor White
Write-Host "  Storage Root   : $DataRoot" -ForegroundColor DarkGray
Write-Host "  Pi Mirror Root : $PiMirror" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  Tip: To test with a real USB HDD plugged into this Windows PC,' -ForegroundColor Yellow
Write-Host '       set $env:MYNAS_DATA_ROOT="E:\MyNAS" before running!' -ForegroundColor Yellow
Write-Host ''
Write-Host 'Starting MyNAS server... Press Ctrl+C to stop cleanly.' -ForegroundColor Cyan

# Open browser after brief delay in background
Start-Job -ScriptBlock {
  param($url)
  Start-Sleep -Seconds 3
  Start-Process $url
} -ArgumentList "http://127.0.0.1:$Port" | Out-Null

node $DistMain
