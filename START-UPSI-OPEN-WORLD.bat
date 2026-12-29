@echo off
rem UPSI Open World — one-click local launcher (builds if needed, starts local server, opens browser)
cd /d "%~dp0"
title UPSI Open World

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required to run the local server.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install --no-audit --no-fund || goto :fail
)

if not exist "dist\index.html" (
  echo Building application...
  call npm run build || goto :fail
)

echo.
echo Starting UPSI Open World at http://localhost:4173/
echo Close this window or press Ctrl+C to stop the server.
echo.
node scripts\serve.mjs --dist --port 4173 --open
goto :eof

:fail
echo.
echo Launch failed. See messages above.
pause
