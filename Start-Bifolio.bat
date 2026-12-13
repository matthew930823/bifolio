@echo off
chcp 65001 >nul
title Bifolio — 原排版雙語學術論文閱讀器
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [Bifolio] 尚未偵測到 Node.js！
  echo 請先安裝 Node.js 20 以上版本：https://nodejs.org/
  echo 安裝完成後重新雙擊本檔案即可一鍵啟動。
  echo.
  pause
  exit /b 1
)

node "%~dp0scripts\launch.mjs" %*
if errorlevel 1 (
  echo.
  echo [Bifolio] 啟動中斷，請查看上方訊息。
  pause
)
