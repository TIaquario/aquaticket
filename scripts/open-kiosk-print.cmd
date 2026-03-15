@echo off
setlocal

set "APP_URL=%~1"
if "%APP_URL%"=="" set "APP_URL=https://192.168.10.20:5173"

set "CHROME_PATH=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME_PATH%" goto run_chrome

set "CHROME_PATH=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME_PATH%" goto run_chrome

echo Chrome nao encontrado. Tentando Microsoft Edge...
set "EDGE_PATH=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE_PATH%" goto run_edge

set "EDGE_PATH=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE_PATH%" goto run_edge

echo Nenhum navegador compativel encontrado.
echo Instale Google Chrome ou Microsoft Edge e tente novamente.
exit /b 1

:run_chrome
echo Abrindo PDV em kiosk-printing com Chrome:
echo %APP_URL%
start "" "%CHROME_PATH%" --kiosk-printing --new-window "%APP_URL%"
exit /b 0

:run_edge
echo Abrindo PDV em kiosk-printing com Edge:
echo %APP_URL%
start "" "%EDGE_PATH%" --kiosk-printing --new-window "%APP_URL%"
exit /b 0

