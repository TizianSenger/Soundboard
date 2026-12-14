@echo off
rem Starts the Soundboard from the repository. The first start installs Electron (once, also behind a company
rem proxy - scripts\install-electron.ps1) and compiles the backend with Maven; after that it starts straight away.
rem The window starts the backend itself and stops it again when it is closed.
rem Your pages, pictures and own sounds are kept in data\ (logs: data\logs\).
setlocal
set "ROOT=%~dp0"
cd /d "%ROOT%"

set "ELECTRON_EXE=%ROOT%desktop\node_modules\electron\dist\electron.exe"
if defined SOUNDBOARD_ELECTRON_PATH (
    if not exist "%SOUNDBOARD_ELECTRON_PATH%" (
        echo SOUNDBOARD_ELECTRON_PATH does not point to an Electron executable:
        echo %SOUNDBOARD_ELECTRON_PATH%
        pause
        exit /b 1
    )
    set "ELECTRON_EXE=%SOUNDBOARD_ELECTRON_PATH%"
)

rem Started from PowerShell 7, the PowerShell 7 module path is inherited, and Windows PowerShell
rem (powershell.exe) then misses some of its own commands. Clearing it makes it use its own defaults.
set "PSModulePath="

rem Never run next to an old instance.
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\stop.ps1" >nul 2>&1

where java >nul 2>&1
if errorlevel 1 (
    echo Java was not found. The Soundboard needs a JDK 21 on the PATH - see README.md, "Voraussetzungen".
    pause
    exit /b 1
)
where mvn >nul 2>&1
if errorlevel 1 (
    echo Maven was not found. The Soundboard needs Maven on the PATH - see README.md, "Voraussetzungen".
    pause
    exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
    echo Node.js/npm was not found. The Soundboard needs Node.js: https://nodejs.org
    pause
    exit /b 1
)

rem Download with the Windows login at the proxy - Electron's own downloader can't do that.
if not defined SOUNDBOARD_ELECTRON_PATH if not exist "%ELECTRON_EXE%" (
    echo Installing Electron - only needed once, this can take a few minutes...
    powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\install-electron.ps1"
)
if not exist "%ELECTRON_EXE%" (
    echo.
    echo Electron could not be installed - see the message above and README.md, section "Proxy".
    pause
    exit /b 1
)

rem Terminals inside VS Code set ELECTRON_RUN_AS_NODE, which makes electron.exe behave like plain
rem Node.js instead of opening a window - clear it for this start.
set "ELECTRON_RUN_AS_NODE="

rem electron.exe is a window program, so "start" returns at once and this console is free.
rem The working directory is desktop\ and "." tells Electron to load the app from there.
cd /d "%ROOT%desktop"
start "" "%ELECTRON_EXE%" .
echo The Soundboard is starting in its own window (the first start compiles the backend - give it a minute).
exit /b 0
