@echo off
rem Builds the Windows installer of the Soundboard: deployment\dist\Soundboard-Setup-<version>.exe
rem (and a ZIP to unpack). Needs no Java, Maven or Node.js on the PCs it is installed on.
rem The sounds in library\ are part of it - put your own sound files there before a release.
rem
rem   release.bat            build
rem   release.bat -Install   build and install on this PC right away
rem   release.bat -Version 1.2.0   build another version than pom.xml's
rem
rem Needs on THIS machine: JDK 21 (with jlink), Maven, Node.js; Electron and Inno Setup 6 are installed the first
rem time if missing. Details: deployment\build.ps1 and docs\release.md.
set "PSModulePath="
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deployment\build.ps1" %*
echo.
pause
