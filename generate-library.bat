@echo off
rem Makes the sounds of the shipped library again: the synthesized effects (library\Effects) and the spoken
rem phrases with the Windows voices (library\Voice Lines), with their names and emojis in library\library.json.
rem Not needed for your own sounds - just put them into library\<Category>\. See docs\library.md.
set "PSModulePath="
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\generate-library.ps1" %*
pause
