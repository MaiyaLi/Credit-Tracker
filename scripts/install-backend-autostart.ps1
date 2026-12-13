$ErrorActionPreference = 'Stop'

$taskName = 'FlowCreditTrackerBackend'
$projectRoot = Split-Path -Parent $PSScriptRoot
$vbsPath = Join-Path $projectRoot 'scripts\run-backend-silent.vbs'
$wscriptPath = Join-Path $env:WINDIR 'System32\wscript.exe'

$action = New-ScheduledTaskAction `
  -Execute $wscriptPath `
  -Argument "//B //Nologo `"$vbsPath`"" `
  -WorkingDirectory $projectRoot

$triggerLogon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$triggerWatchdog = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -DontStopOnIdleEnd `
  -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Days 0) `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -StartWhenAvailable

Register-ScheduledTask `
  -TaskName $taskName `
  -Action $action `
  -Trigger @($triggerLogon, $triggerWatchdog) `
  -Settings $settings `
  -Description 'Keeps Flow Credit Tracker local backend & dashboard silently running with no terminal window.' `
  -Force | Out-Null

Write-Output "Registered silent Scheduled Task '$taskName' using wscript.exe."
