@echo off
setlocal
pushd "%~dp0" || exit /b 1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0scripts\windows.ps1"
set "result=%errorlevel%"
popd
if not "%result%"=="0" (
  echo See README.md - Windows troubleshooting.
  pause
)
exit /b %result%
