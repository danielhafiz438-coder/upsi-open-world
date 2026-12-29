@echo off
rem UPSI Open World — local-network launcher for phones/tablets on the same private Wi-Fi.
rem Do NOT port-forward this server to the internet.
cd /d "%~dp0"
title UPSI Open World (LAN)

if not exist "dist\index.html" (
  echo Build first with npm run build, then run this again.
  pause
  exit /b 1
)
echo Starting on http://0.0.0.0:4173 (private network only).
echo Open the printed LAN address from your phone or tablet on the same Wi-Fi.
echo.
node scripts\serve.mjs --dist --port 4173 --lan --open
