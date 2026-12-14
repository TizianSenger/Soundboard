@echo off
rem Stops a Soundboard started from this repository (window and backend) - e.g. when it hangs.
set "PSModulePath="
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop.ps1"
