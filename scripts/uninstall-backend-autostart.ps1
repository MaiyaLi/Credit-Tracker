$ErrorActionPreference = 'Stop'

$taskName = 'FlowCreditTrackerBackend'
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
Write-Output "Unregistered Windows Scheduled Task '$taskName' (if it existed)."
