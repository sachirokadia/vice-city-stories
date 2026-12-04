@echo off
setlocal
cd /d "%~dp0"
set "GAME_URL=http://127.0.0.1:4173/"
powershell -NoProfile -Command "try { if ((Invoke-WebRequest -UseBasicParsing -Uri $env:GAME_URL -TimeoutSec 2).Content.Contains('<title>Harbor Ledger</title>')) { exit 0 } } catch {} exit 1" >nul 2>&1
if not errorlevel 1 (
  start "" "%GAME_URL%"
  exit /b 0
)
if not exist node_modules\vite\bin\vite.js (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run build
if errorlevel 1 goto failed
call npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --open
if not errorlevel 1 exit /b 0
:failed
echo Harbor Ledger could not start. See the message above.
pause
exit /b 1
