# Builds the Soundboard as a self-contained Windows app: needs no Java, Maven or Node.js on the PC it is installed on.
#
#   deployment\build\Soundboard\                      the app (Soundboard.exe, resources\...)
#   deployment\dist\Soundboard-Setup-<version>.exe    the setup wizard (Inno Setup, installer\soundboard.iss): where to
#                                                     install, shortcuts, uninstall in Settings > Apps; no admin rights
#   deployment\dist\Soundboard-<version>-win-x64.zip  to unpack and run, nothing to install
#
# The sound library of the repository (library\, with everything you put there) is part of the app: every installation
# has those sounds. Sounds a user imports in the app stay in that user's %APPDATA%\Soundboard.
#
# Run it through release.bat. Parameters:
#   -Install         runs the setup afterwards (installs on this PC)
#   -Version x.y.z   builds another version than pom.xml's
#
# Needs on THIS machine: JDK 21 (with jlink), Maven, Node.js. Electron and Inno Setup 6 are installed the first time if
# missing (scripts\install-electron.ps1, scripts\install-innosetup.ps1 - also behind the company proxy).
param(
    [switch]$Install,
    [string]$Version = ''
)
$ErrorActionPreference = 'Stop'

$deploy = $PSScriptRoot
$root = Split-Path -Parent $deploy
$buildDir = Join-Path $deploy 'build'
$out = Join-Path $buildDir 'Soundboard'
$dist = Join-Path $deploy 'dist'
$desktop = Join-Path $root 'desktop'

# Java modules a Spring Boot web backend needs. Generous on purpose - a missing one only shows up at runtime.
# jdk.crypto.mscapi: the Windows certificate store; jdk.localedata: German number and date formats.
$modules = @(
    'java.base', 'java.datatransfer', 'java.desktop', 'java.instrument', 'java.logging', 'java.management',
    'java.naming', 'java.net.http', 'java.prefs', 'java.rmi', 'java.scripting', 'java.security.jgss',
    'java.security.sasl', 'java.sql', 'java.transaction.xa', 'java.xml', 'java.xml.crypto',
    'jdk.charsets', 'jdk.crypto.cryptoki', 'jdk.crypto.ec', 'jdk.crypto.mscapi', 'jdk.localedata',
    'jdk.management', 'jdk.naming.dns', 'jdk.net', 'jdk.unsupported', 'jdk.zipfs'
) -join ','

function Step($text) {
    Write-Host ''
    Write-Host "==> $text" -ForegroundColor Cyan
}

function Require($command, $hint) {
    if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { throw "'$command' was not found. $hint" }
}

Require 'mvn' 'Install Maven and put it on the PATH.'
Require 'java' 'Install a JDK 21 and put it on the PATH.'
Require 'npm' 'Install Node.js (https://nodejs.org).'

[xml]$pom = Get-Content (Join-Path $root 'pom.xml')
$jarVersion = $pom.project.version
$version = if ($Version) { $Version } else { $jarVersion }
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "The version must look like 1.2.3, not '$version'." }

# Inno Setup's compiler - installed for this user the first time (no admin rights).
function Find-Iscc {
    @(
        $env:INNO_ISCC,
        (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'),
        (Join-Path $env:ProgramFiles 'Inno Setup 6\ISCC.exe')
    ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}
$iscc = Find-Iscc
if (-not $iscc) {
    Write-Host 'Inno Setup 6 is missing - installing it (once, for this user only).' -ForegroundColor Yellow
    $env:PSModulePath = $null
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'scripts\install-innosetup.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Inno Setup could not be installed - see the message above.' }
    $iscc = Find-Iscc
    if (-not $iscc) { throw 'Inno Setup 6 was not found after installing it. Set INNO_ISCC to the path of ISCC.exe.' }
}

Write-Host "Building Soundboard $version"

# ---- 0. clean ----
Step '0/6 Removing the results of earlier runs'
# A Soundboard.exe started from build\ (to try the build) keeps its files open - it is ours, so it is closed.
Get-Process Soundboard, soundboard-backend -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and $_.Path.StartsWith($buildDir, [StringComparison]::OrdinalIgnoreCase) } |
    Stop-Process -Force -ErrorAction SilentlyContinue
foreach ($folder in $buildDir, $dist) {
    if (Test-Path $folder) { Remove-Item $folder -Recurse -Force }
}
New-Item -ItemType Directory -Force $out, $dist | Out-Null

# ---- 1. backend ----
Step '1/6 Building the backend (mvn clean package)'
Push-Location $root
try {
    & mvn -q -DskipTests clean package
    if ($LASTEXITCODE -ne 0) { throw 'mvn clean package failed - see the output above.' }
} finally {
    Pop-Location
}
$jar = Get-Item (Join-Path $root "target\soundboard-backend-$jarVersion.jar")
Write-Host "Backend: $($jar.Name) ($([math]::Round($jar.Length / 1MB)) MB)"

# ---- 2. Electron ----
Step '2/6 Electron'
$electronDist = Join-Path $desktop 'node_modules\electron\dist'
if ($env:SOUNDBOARD_ELECTRON_PATH) {
    $electronDist = Split-Path -Parent $env:SOUNDBOARD_ELECTRON_PATH
    Write-Host "Using the Electron from SOUNDBOARD_ELECTRON_PATH: $electronDist" -ForegroundColor Yellow
} elseif (-not (Test-Path (Join-Path $electronDist 'electron.exe'))) {
    $env:PSModulePath = $null
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'scripts\install-electron.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Electron could not be installed - see the message above.' }
}
if (-not (Test-Path (Join-Path $electronDist 'electron.exe'))) { throw "No electron.exe in $electronDist." }

# ---- 3. Java runtime ----
Step '3/6 Small Java runtime (jlink)'
# java prints its settings on stderr; through cmd so PowerShell doesn't treat that as an error.
$settings = cmd /c 'java -XshowSettings:properties -version 2>&1'
$javaHome = ($settings | Where-Object { $_ -match '^\s*java\.home\s*=' } | Select-Object -First 1) -replace '^\s*java\.home\s*=\s*', ''
$jlink = Join-Path $javaHome 'bin\jlink.exe'
if (-not (Test-Path $jlink)) { throw "jlink was not found in $javaHome - a full JDK 21 is needed, not only a JRE." }
$jreTemp = Join-Path $buildDir 'jre'
& $jlink --add-modules $modules --strip-debug --no-header-files --no-man-pages --compress=zip-6 --output $jreTemp
if ($LASTEXITCODE -ne 0) { throw 'jlink failed - see the output above.' }
# The JDK's certificate list, with what the IT added (company proxies that inspect HTTPS).
$jdkCacerts = Join-Path $javaHome 'lib\security\cacerts'
if (Test-Path $jdkCacerts) { Copy-Item $jdkCacerts (Join-Path $jreTemp 'lib\security\cacerts') -Force }

# ---- 4. assemble ----
Step '4/6 Putting the app together'
Copy-Item (Join-Path $electronDist '*') $out -Recurse -Force
Rename-Item (Join-Path $out 'electron.exe') 'Soundboard.exe'
# Our icon and name in the program file (Explorer, taskbar, task manager) instead of Electron's.
$rcedit = Join-Path $desktop 'node_modules\rcedit\bin\rcedit-x64.exe'
if (-not (Test-Path $rcedit)) {
    Push-Location $desktop
    try {
        cmd /c 'npm install --ignore-scripts --no-audit --no-fund 2>&1' | Write-Host
        if ($LASTEXITCODE -ne 0) { throw 'npm install failed. Behind a proxy: see README.md, section "Proxy".' }
    } finally {
        Pop-Location
    }
}
& $rcedit (Join-Path $out 'Soundboard.exe') --set-icon (Join-Path $desktop 'icon.ico') `
    --set-version-string ProductName 'Soundboard' --set-version-string FileDescription 'Soundboard' `
    --set-version-string CompanyName 'Tizian Senger' --set-version-string OriginalFilename 'Soundboard.exe' `
    --set-file-version $version --set-product-version $version
if ($LASTEXITCODE -ne 0) { throw 'Setting the program icon failed.' }
Remove-Item (Join-Path $out 'resources\default_app.asar') -Force -ErrorAction SilentlyContinue
# Only German and English UI strings for Chromium - saves ~40 MB.
Get-ChildItem (Join-Path $out 'locales') -Filter '*.pak' |
    Where-Object { $_.Name -notin @('de.pak', 'en-US.pak', 'en-GB.pak') } | Remove-Item -Force

# The window's code: main process, preload, page. Not the tests (test\, src\ui-test\).
$appDir = Join-Path $out 'resources\app'
New-Item -ItemType Directory -Force $appDir | Out-Null
Copy-Item (Join-Path $desktop 'main.js'), (Join-Path $desktop 'preload.cjs') $appDir
Copy-Item (Join-Path $desktop 'renderer'), (Join-Path $desktop 'icons') $appDir -Recurse
New-Item -ItemType Directory -Force (Join-Path $appDir 'src') | Out-Null
Get-ChildItem (Join-Path $desktop 'src') -File -Filter '*.js' | Copy-Item -Destination (Join-Path $appDir 'src')
# Electron reads name, version and entry point from here; "type: module" makes main.js an ES module.
$packageJson = [ordered]@{ name = 'soundboard'; productName = 'Soundboard'; version = $version; type = 'module'; main = 'main.js' }
($packageJson | ConvertTo-Json) | Set-Content -Path (Join-Path $appDir 'package.json') -Encoding ASCII
# Every module main.js imports must be there - better no build than an app that ends at its start.
foreach ($import in Select-String -Path (Join-Path $appDir 'main.js') -Pattern "from '\./(src/[^']+)'" -AllMatches) {
    foreach ($match in $import.Matches) {
        if (-not (Test-Path (Join-Path $appDir $match.Groups[1].Value))) { throw "main.js imports $($match.Groups[1].Value), which is not in the app." }
    }
}

New-Item -ItemType Directory -Force (Join-Path $out 'resources\backend') | Out-Null
Copy-Item $jar.FullName (Join-Path $out 'resources\backend\soundboard.jar')
Move-Item $jreTemp (Join-Path $out 'resources\jre')
# The backend runs as soundboard-backend.exe: a "taskkill /IM java.exe" must not end the soundboard.
Copy-Item (Join-Path $out 'resources\jre\bin\java.exe') (Join-Path $out 'resources\jre\bin\soundboard-backend.exe')
# The sound library, with everything in the repository's library\ folder.
Copy-Item (Join-Path $root 'library') (Join-Path $out 'resources\library') -Recurse
$soundCount = @(Get-ChildItem (Join-Path $out 'resources\library') -Recurse -File | Where-Object { $_.Extension -in '.mp3', '.wav', '.ogg', '.oga', '.flac', '.m4a', '.aac', '.opus', '.webm' }).Count
Copy-Item (Join-Path $deploy 'README.txt') $out

$size = (Get-ChildItem $out -Recurse -File | Measure-Object Length -Sum).Sum
Write-Host "App folder: $out ($([math]::Round($size / 1MB)) MB, $soundCount sounds in the library)"

# ---- 5. ZIP ----
Step '5/6 ZIP'
$zip = Join-Path $dist "Soundboard-$version-win-x64.zip"
# Windows' own tar, by its full path: from Git Bash, Git's tar comes first and can't make a ZIP.
$windowsTar = Join-Path $env:SystemRoot 'System32\tar.exe'
if (Test-Path $windowsTar) {
    & $windowsTar -a -c -f $zip -C $buildDir 'Soundboard'
    if ($LASTEXITCODE -ne 0) { throw 'Creating the ZIP failed.' }
} else {
    Compress-Archive -Path $out -DestinationPath $zip
}
Write-Host "ZIP: $zip ($([math]::Round((Get-Item $zip).Length / 1MB)) MB)"

# ---- 6. setup ----
Step '6/6 Setup wizard (Inno Setup)'
# The wizard's pictures in the app's look: dark, the icon, the name - made here, nothing to keep.
$images = Join-Path $buildDir 'images'
New-Item -ItemType Directory -Force $images | Out-Null
Add-Type -AssemblyName System.Drawing
$logo = [System.Drawing.Image]::FromFile((Join-Path $desktop 'icons\icon.png'))
function WizardPicture($file, $width, $height, $withName) {
    $bitmap = [System.Drawing.Bitmap]::new($width, $height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = 'AntiAlias'
    $graphics.InterpolationMode = 'HighQualityBicubic'
    $graphics.TextRenderingHint = 'AntiAliasGridFit'
    $rect = [System.Drawing.Rectangle]::new(0, 0, $width, $height)
    $top = [System.Drawing.Color]::FromArgb(28, 22, 54)
    $bottom = [System.Drawing.Color]::FromArgb(7, 8, 12)
    $graphics.FillRectangle([System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, $top, $bottom, [single]90), $rect)
    if ($withName) {
        $size = [int]($width * 0.62)
        $graphics.DrawImage($logo, [int](($width - $size) / 2), [int]($height * 0.22), $size, $size)
        $font = [System.Drawing.Font]::new('Segoe UI Semibold', [single]($width / 12), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
        $format = [System.Drawing.StringFormat]::new()
        $format.Alignment = 'Center'
        $brush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(233, 235, 243))
        $graphics.DrawString('SOUNDBOARD', $font, $brush, [System.Drawing.RectangleF]::new(0, [single]($height * 0.22 + $size + $width * 0.08), $width, [single]($width / 5)), $format)
        $violet = [System.Drawing.Color]::FromArgb(124, 92, 255)
        $line = [System.Drawing.Rectangle]::new(0, $height - [int]($height * 0.012) - 1, $width, [int]($height * 0.012) + 1)
        $graphics.FillRectangle([System.Drawing.Drawing2D.LinearGradientBrush]::new($line, $violet, $bottom, [single]0), $line)
    } else {
        $margin = [int]($width * 0.08)
        $graphics.DrawImage($logo, $margin, $margin, $width - 2 * $margin, $height - 2 * $margin)
    }
    $graphics.Dispose()
    $bitmap.Save($file, [System.Drawing.Imaging.ImageFormat]::Bmp)
    $bitmap.Dispose()
}
WizardPicture (Join-Path $images 'wizard.bmp') 164 314 $true
WizardPicture (Join-Path $images 'wizard-2x.bmp') 328 628 $true
WizardPicture (Join-Path $images 'wizard-small.bmp') 55 55 $false
WizardPicture (Join-Path $images 'wizard-small-2x.bmp') 110 110 $false
$logo.Dispose()

& $iscc /Q "/DAppVersion=$version" "/DAppDir=$out" "/DOutputDir=$dist" "/DImages=$images" "/DIconFile=$(Join-Path $desktop 'icon.ico')" (Join-Path $deploy 'installer\soundboard.iss')
if ($LASTEXITCODE -ne 0) { throw 'Inno Setup could not build the setup - see the output above.' }
$setup = Join-Path $dist "Soundboard-Setup-$version.exe"
if (-not (Test-Path $setup)) { throw "Inno Setup did not create $setup." }
Write-Host "Setup: $setup ($([math]::Round((Get-Item $setup).Length / 1MB)) MB)"

Write-Host ''
Write-Host 'Done:' -ForegroundColor Green
Write-Host "  $setup  - the setup wizard (no admin rights)" -ForegroundColor Green
Write-Host "  $zip  - unpack and start Soundboard.exe" -ForegroundColor Green

if ($Install) {
    Step 'Installing on this PC'
    $process = Start-Process $setup -PassThru -Wait
    if ($process.ExitCode -ne 0) { throw "The setup ended with code $($process.ExitCode)." }
    Write-Host 'Installed.' -ForegroundColor Green
}
