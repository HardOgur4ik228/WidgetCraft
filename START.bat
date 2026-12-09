@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22.12 or newer and run START.bat again.
  pause
  exit /b 1
)
if not defined STUDIO_PORT set STUDIO_PORT=4317
powershell -NoProfile -Command "try { if ((Invoke-RestMethod 'http://127.0.0.1:%STUDIO_PORT%/api/health' -TimeoutSec 1).ok) { exit 0 } } catch {}; exit 1"
if not errorlevel 1 (
  start "" "http://127.0.0.1:%STUDIO_PORT%"
  exit /b 0
)
if not exist node_modules\.bin\vite.cmd (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
call npm.cmd run build
if errorlevel 1 goto failed
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 30; $i++) { try { if ((Invoke-RestMethod 'http://127.0.0.1:%STUDIO_PORT%/api/health' -TimeoutSec 1).ok) { Start-Process 'http://127.0.0.1:%STUDIO_PORT%'; break } } catch {}; Start-Sleep -Milliseconds 500 }"
call npm.cmd start
if errorlevel 1 goto failed
exit /b 0
:failed
echo Scriptable Studio could not start.
pause
exit /b 1
