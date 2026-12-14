# Stops a running Soundboard started from this repository: the Electron window and the backend behind it.
# Used by start.bat (a new start never runs next to an old instance, e.g. one still running old code after a git pull)
# and stop.bat. Only Electron processes from this repository's desktop folder - never other Electron apps (VS Code, Teams).
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$electronDir = Join-Path $root 'desktop'

$electron = @(Get-CimInstance Win32_Process -Filter "Name = 'electron.exe'" | Where-Object {
    $_.ExecutablePath -and $_.ExecutablePath.StartsWith($electronDir, [System.StringComparison]::OrdinalIgnoreCase)
})
if ($electron.Count -gt 0) {
    Write-Output 'Closing the Soundboard window'
    foreach ($entry in $electron) {
        $process = Get-Process -Id $entry.ProcessId
        if ($process -and $process.MainWindowHandle -ne 0) { $null = $process.CloseMainWindow() }
    }
    Start-Sleep -Seconds 2
    foreach ($entry in $electron) { Stop-Process -Id $entry.ProcessId -Force }
}

# What may be left of the backend: Java processes of this app (by its main class, not a loose name).
$java = @(Get-CimInstance Win32_Process -Filter "Name = 'java.exe'" | Where-Object {
    $_.CommandLine -like '*com.soundboard.SoundboardApplication*' -or $_.CommandLine -like '*soundboard-backend*'
})
foreach ($entry in $java) {
    Write-Output "Stopping backend process $($entry.ProcessId)"
    Stop-Process -Id $entry.ProcessId -Force
}
