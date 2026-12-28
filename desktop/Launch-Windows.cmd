@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0node_modules\electron\dist\electron.exe" goto launch
where npm.cmd >nul 2>nul
if errorlevel 1 goto browser
echo Installing the desktop runtime. This is needed once only.
call npm.cmd install --no-audit --no-fund
if errorlevel 1 goto browser
if not exist "%~dp0node_modules\electron\dist\electron.exe" call npm.cmd exec -- install-electron --no
if not exist "%~dp0node_modules\electron\dist\electron.exe" goto browser
:launch
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
exit /b
:browser
echo Opening the browser edition instead. To use the desktop edition, install Node.js LTS.
start "" "%~dp0..\app\index.html"
