# Installs Inno Setup 6 (the compiler for the Soundboard's setup wizard) for the current user - no admin
# rights, also behind the company proxy: downloaded with PowerShell, which logs in to the proxy with
# the Windows account like the browser does, checked against its SHA-256, installed silently into
# %LOCALAPPDATA%\Programs\Inno Setup 6.
#
# Used by deployment\build.ps1 when Inno Setup is missing. Proxy: HTTPS_PROXY if set, otherwise the
# Windows proxy settings. INNO_SETUP_URL: another place to get the same installer from (a mirror).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # the progress bar makes Invoke-WebRequest very slow

$version = '6.7.3'
$file = "innosetup-$version.exe"
$expected = '9c73c3bae7ed48d44112a0f48e66742c00090bdb5bef71d9d3c056c66e97b732'
$target = Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6'
$iscc = Join-Path $target 'ISCC.exe'

if (Test-Path $iscc) {
    Write-Output 'Inno Setup is already installed.'
    exit 0
}

# SHA-256 with .NET directly (Get-FileHash is missing in some Windows PowerShell setups, see install-electron.ps1).
function Get-Sha256($path) {
    $stream = [IO.File]::OpenRead($path)
    try {
        $sha = [Security.Cryptography.SHA256]::Create()
        return ([BitConverter]::ToString($sha.ComputeHash($stream)) -replace '-', '').ToLowerInvariant()
    } finally {
        $stream.Dispose()
    }
}

$url = if ($env:INNO_SETUP_URL) { $env:INNO_SETUP_URL } else { "https://github.com/jrsoftware/issrc/releases/download/is-$($version -replace '\.', '_')/$file" }
$installer = Join-Path $env:TEMP $file
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$request = @{ Uri = $url; OutFile = $installer; UseBasicParsing = $true; UseDefaultCredentials = $true }
$proxy = if ($env:HTTPS_PROXY) { $env:HTTPS_PROXY } elseif ($env:https_proxy) { $env:https_proxy } else { $null }
if ($proxy) {
    $request.Proxy = $proxy
    $request.ProxyUseDefaultCredentials = $true
} else {
    # The Windows proxy settings (as in the browser), logged in with the Windows account.
    [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials
}

if ((Test-Path $installer) -and (Get-Sha256 $installer) -eq $expected) {
    Write-Output "Using the already downloaded $file."
} else {
    Write-Output "Downloading Inno Setup $version (about 10 MB) - only needed once..."
    Write-Output "  $url"
    try {
        Invoke-WebRequest @request
    } catch {
        throw "Download failed: $($_.Exception.Message)`nInstall Inno Setup 6 yourself (https://jrsoftware.org/isdl.php, 'Install for me only'), or set INNO_SETUP_URL to a mirror of $file."
    }
    $actual = Get-Sha256 $installer
    if ($actual -ne $expected) {
        Remove-Item $installer -Force -ErrorAction SilentlyContinue
        throw "The downloaded $file does not match its SHA-256 (got $actual) - not installed. A proxy may have changed it."
    }
}

Write-Output "Installing Inno Setup $version for $env:USERNAME (no admin rights)..."
# /CURRENTUSER: for this user only, into %LOCALAPPDATA%\Programs; /SP-: no "this will install" question.
$process = Start-Process $installer -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/CURRENTUSER', "/DIR=`"$target`"" -Wait -PassThru
if ($process.ExitCode -ne 0 -or -not (Test-Path $iscc)) {
    throw "Inno Setup could not be installed (exit code $($process.ExitCode)). Install it yourself: https://jrsoftware.org/isdl.php ('Install for me only')."
}
Write-Output "Inno Setup is installed: $iscc"
