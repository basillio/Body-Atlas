@echo off
setlocal
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS or newer from https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules\google-auth-library goto install
if not exist node_modules\pg goto install
if exist node_modules\vite goto build
:install
call npm ci --no-audit --no-fund
if errorlevel 1 goto failed
:build
call npm run build
if errorlevel 1 goto failed
echo Open the Body Atlas address printed below in your browser.
call npm start
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
