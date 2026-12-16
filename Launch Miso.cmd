@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Install the project first. See README.md for setup.
  pause
  exit /b 1
)
start "Miso Systems" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
