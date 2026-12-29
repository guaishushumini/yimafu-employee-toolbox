@echo off
setlocal
set "URL=%YMF_WORKBENCH_URL%"
if "%URL%"=="" set "URL=https://yg.payymf.com"
set "COMPANION=%URL%/companion.html"
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="%URL%"
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="%COMPANION%"
  exit /b 0
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app="%URL%"
  start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app="%COMPANION%"
  exit /b 0
)
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="%URL%"
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="%COMPANION%"
  exit /b 0
)
start "" "%URL%"
