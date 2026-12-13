$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverEntry = Join-Path $projectRoot 'apps\server\dist\index.js'
$logsDir = Join-Path $projectRoot 'logs'
$logFile = Join-Path $logsDir 'server.log'

if (-not (Test-Path $serverEntry)) {
  throw "Server build not found at $serverEntry. Run 'npm run build' first."
}

New-Item -ItemType Directory -Force -Path $logsDir | Out-Null

# Check if port 4000 is already listening
$existing = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
  Write-Output "Backend already listening on port 4000 (PID $($existing[0].OwningProcess))."
  exit 0
}

$nodePath = (Get-Command node).Source
Start-Process -FilePath $nodePath `
  -ArgumentList "`"$serverEntry`"" `
  -WorkingDirectory (Join-Path $projectRoot 'apps\server') `
  -WindowStyle Hidden `
  -RedirectStandardOutput $logFile `
  -RedirectStandardError (Join-Path $logsDir 'server.err.log')

Write-Output "Flow Credit Tracker backend started in background."
