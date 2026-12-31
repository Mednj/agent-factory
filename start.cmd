@echo off
title Agent Factory
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Agent Factory needs Node.js 18 or newer. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
node launch.js --open %*
pause
