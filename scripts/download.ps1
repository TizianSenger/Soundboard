# What the install scripts share (install-electron.ps1, install-ffmpeg.ps1): a download through the company proxy with
# the Windows login - as the browser does it; npm's and the packages' own downloaders can't log in to a proxy that wants
# Windows authentication (Negotiate/Kerberos) and fail with "407 Proxy Authentication Required" - checked against the
# SHA-256 checksum the caller knows. Dot-source it: . (Join-Path $PSScriptRoot 'download.ps1')
#
# Proxy: HTTPS_PROXY if set, otherwise the Windows proxy settings.

# SHA-256 with .NET directly: Get-FileHash is missing when this runs in Windows PowerShell 5.1
# started from PowerShell 7, which hands over a module path 5.1 can't load from.
function Get-Sha256($path) {
    $stream = [IO.File]::OpenRead($path)
    try {
        $sha = [Security.Cryptography.SHA256]::Create()
        return ([BitConverter]::ToString($sha.ComputeHash($stream)) -replace '-', '').ToLowerInvariant()
    } finally {
        $stream.Dispose()
    }
}

# $url to $file, checked against $sha256 - a complete file from an earlier attempt is used again. $what: what it is, for
# the output ("Electron 44.5.1 (about 140 MB)"); $hint: what to do when the proxy refuses it.
function Save-CheckedDownload($url, $file, $sha256, $what, $hint) {
    $expected = $sha256.ToLowerInvariant()
    if ((Test-Path $file) -and (Get-Sha256 $file) -eq $expected) {
        Write-Output "Using the already downloaded $(Split-Path $file -Leaf)."
        return
    }
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $request = @{ Uri = $url; OutFile = $file; UseBasicParsing = $true; UseDefaultCredentials = $true }
    $proxy = if ($env:HTTPS_PROXY) { $env:HTTPS_PROXY } elseif ($env:https_proxy) { $env:https_proxy } else { $null }
    if ($proxy) {
        $request.Proxy = $proxy
        $request.ProxyUseDefaultCredentials = $true
    } else {
        # The Windows proxy settings (as in the browser), logged in with the Windows account.
        [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials
    }
    Write-Output "Downloading $what..."
    Write-Output "  $url"
    try {
        Invoke-WebRequest @request
    } catch {
        throw "Download failed: $($_.Exception.Message)`n$hint"
    }
    $actual = Get-Sha256 $file
    if ($actual -ne $expected) {
        Remove-Item $file -Force
        throw "Checksum mismatch for $(Split-Path $file -Leaf) - the download is damaged or was altered (expected $expected, got $actual)."
    }
    Write-Output 'Checksum OK.'
}
