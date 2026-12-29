@echo off
setlocal
set "URL=%~1"
if "%URL%"=="" set "URL=%YMF_WORKBENCH_URL%"
if "%URL%"=="" set "URL=https://yg.payymf.com"
set "COMPANION=%URL%/companion.html"
set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%LocalAppData%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" --app="%URL%"
  start "" "%EDGE%" --app="%COMPANION%"
  exit /b 0
)
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" --app="%URL%"
  start "" "%CHROME%" --app="%COMPANION%"
  exit /b 0
)
start "" "%URL%"
