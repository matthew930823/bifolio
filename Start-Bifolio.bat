@echo off
setlocal
title Bifolio Paper Reader
cd /d "%~dp0"
chcp 65001 >nul

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [Bifolio] Node.js was not found.
  echo Please install Node.js 20+ from https://nodejs.org/
  echo.
  pause
  exit /b 1
)

node scripts\launch.mjs %*
if errorlevel 1 (
  echo.
  echo [Bifolio] Startup failed. See details above.
  pause
)
