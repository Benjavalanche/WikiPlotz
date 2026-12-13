@echo off
title WikiPlotz: fetch plots and build the website
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
node tools\fetch_wiki.js
node tools\lint.js
node tools\build.js
echo.
echo Done. The website file is web\index.html
pause
