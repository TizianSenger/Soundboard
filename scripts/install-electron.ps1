# Installs Electron for desktop\ - also behind the company proxy.
#
# Electron's own downloader (run by npm) can't log in to a proxy that wants Windows
# authentication (Negotiate/Kerberos) and fails with "407 Proxy Authentication Required".
# So: npm only fetches the electron package (that goes through the npm registry proxy, which
# works), and this script downloads the Electron program itself with PowerShell, which logs in
# to the proxy with the Windows account like the browser does. The download is checked against
# the SHA-256 checksum that ships inside the electron npm package.
#
# Used by start.bat and deployment\build.ps1. Proxy: HTTPS_PROXY if set, otherwise the Windows
# proxy settings (download.ps1).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # the progress bar makes Invoke-WebRequest very slow
. (Join-Path $PSScriptRoot 'download.ps1') # Save-CheckedDownload: through the proxy with the Windows login, checked

$root = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $root 'desktop'
$package = Join-Path $desktop 'node_modules\electron'
$dist = Join-Path $package 'dist'

if (Test-Path (Join-Path $dist 'electron.exe')) {
    Write-Output 'Electron is already installed.'
    exit 0
}

# 1. The npm package (version, checksums) - without its download script, which is what fails.
if (-not (Test-Path (Join-Path $package 'package.json'))) {
    Write-Output 'Installing the electron npm package...'
    Push-Location $desktop
    try {
        & npm install --ignore-scripts --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'npm install failed. Behind a proxy: see README.md, section "Proxy".' }
    } finally {
        Pop-Location
    }
}

$version = (Get-Content (Join-Path $package 'package.json') -Raw | ConvertFrom-Json).version
$file = "electron-v$version-win32-x64.zip"
$checksums = Get-Content (Join-Path $package 'checksums.json') -Raw | ConvertFrom-Json
$expected = $checksums.$file
if (-not $expected) { throw "No checksum for $file in the electron package." }

# 2. Download through the proxy with the Windows login, checked.
$mirror = if ($env:ELECTRON_MIRROR) { $env:ELECTRON_MIRROR.TrimEnd('/') + '/' } else { 'https://github.com/electron/electron/releases/download/' }
$zip = Join-Path $env:TEMP $file
Save-CheckedDownload "${mirror}v$version/$file" $zip $expected "Electron $version (about 140 MB)" `
    'If the proxy refuses it, ask IT for an Electron mirror and set ELECTRON_MIRROR, or use SOUNDBOARD_ELECTRON_PATH (README.md, section "Proxy").'

# 3. Unpack.
Write-Output 'Unpacking...'
if (Test-Path $dist) { Remove-Item $dist -Recurse -Force }
New-Item -ItemType Directory -Force $dist | Out-Null
# Windows' own tar unpacks ZIPs much faster than Expand-Archive. By its full path: started from Git Bash, Git's tar comes
# first on the PATH - it can't unpack a ZIP and takes "C:" for a host.
$windowsTar = Join-Path $env:SystemRoot 'System32\tar.exe'
if (Test-Path $windowsTar) {
    & $windowsTar -x -f $zip -C $dist
    if ($LASTEXITCODE -ne 0) { throw 'Unpacking failed.' }
} else {
    Expand-Archive -Path $zip -DestinationPath $dist
}
# What the electron package's own installer writes; tells require('electron') where the program is.
Set-Content -Path (Join-Path $package 'path.txt') -Value 'electron.exe' -NoNewline -Encoding ASCII
Remove-Item $zip -Force
Write-Output "Electron $version installed."
