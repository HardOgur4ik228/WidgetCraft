@echo off
setlocal
cd /d "%~dp0"

if exist "WidgetCraft.exe" (
  start "" "WidgetCraft.exe"
  exit /b 0
)

where node >nul 2>nul
if errorlevel 1 (
  echo The source checkout requires Node.js 22.12 or newer.
  echo The Windows installer and portable ZIP include everything WidgetCraft needs.
  pause
  exit /b 1
)

if not exist "node_modules\.bin\electron.cmd" (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
call npm.cmd run build
if errorlevel 1 goto failed
call npm.cmd run desktop
if errorlevel 1 goto failed
exit /b 0

:failed
echo WidgetCraft could not start from this source checkout.
pause
exit /b 1
