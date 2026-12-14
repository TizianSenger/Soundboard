@echo off
rem Runs every automatic test of the Soundboard, with test coverage:
rem   1. Java backend      mvn verify      (JUnit, JaCoCo: fails below 85 % of lines) - target\site\jacoco\index.html
rem   2. JavaScript units  npm test        (node:test, fails below 90 % of lines)
rem   3. UI test           electron . --ui-test   (clicks through the real app, fails below 80 % of the page's lines)
rem                                        - target\ui-test\report.txt, screenshots
rem   test.bat java | js | ui    runs only that part.
setlocal
set "ROOT=%~dp0"
set "PSModulePath="
set "ELECTRON_RUN_AS_NODE="
set "PART=%~1"
set "FAILED="

if "%PART%"=="" goto java
if /I "%PART%"=="java" goto java
if /I "%PART%"=="js" goto js
if /I "%PART%"=="ui" goto ui
echo Unknown part "%PART%" - use java, js or ui.
exit /b 2

:java
echo.
echo ===== 1/3 Java backend: mvn verify =====
cd /d "%ROOT%"
call mvn -q verify
if errorlevel 1 (set "FAILED=%FAILED% java") else echo Java tests passed - coverage report: target\site\jacoco\index.html
if not "%PART%"=="" goto done

:js
echo.
echo ===== 2/3 JavaScript units: npm test =====
cd /d "%ROOT%desktop"
if not exist "node_modules\electron\dist\electron.exe" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\install-electron.ps1"
)
call npm test
if errorlevel 1 set "FAILED=%FAILED% js"
if not "%PART%"=="" goto done

:ui
echo.
echo ===== 3/3 UI test: the real app, clicked through =====
cd /d "%ROOT%desktop"
if not exist "node_modules\electron\dist\electron.exe" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\install-electron.ps1"
)
"node_modules\electron\dist\electron.exe" . --ui-test
if errorlevel 1 set "FAILED=%FAILED% ui"

:done
echo.
if defined FAILED (
    echo FAILED:%FAILED%
    exit /b 1
)
echo All tests passed.
exit /b 0
