@echo off
setlocal

set ROOT=%~dp0..
set BIND_HOST=0.0.0.0
set BACKEND_PORT=3000
set PDV_PORT=5173
set SITE_PORT=5174
set PUBLIC_HOST=192.168.10.20

rem Catraca monitor (alinhado com Sirius atual)
set CATRACA_MONITOR_ENABLED=true
set CATRACA_MONITOR_HOST=0.0.0.0
set CATRACA_MONITOR_PORT=20041
set CATRACA_MONITOR_MODE=real

pushd "%ROOT%"

echo Iniciando AquaTicket - TODOS OS SERVICOS...
echo.
echo [1/5] Backend API........ http://%PUBLIC_HOST%:%BACKEND_PORT%
echo [2/5] PDV Frontend....... https://%PUBLIC_HOST%:%PDV_PORT%
echo [3/5] Site Publico....... http://%PUBLIC_HOST%:%SITE_PORT%
echo [4/5] Worker Fiscal...... fila fiscalQueue
echo [5/5] Worker Banco....... fila dbUpdateQueue
echo.
echo Pre-requisito: PostgreSQL e Redis precisam estar rodando.

echo.
echo Encerrando instancias anteriores do ambiente homolog...
call "%ROOT%\scripts\stop-homolog.cmd" >nul 2>&1

start "AquaTicket Backend" cmd /k "cd /d "%ROOT%" && set HOST=%BIND_HOST% && set PORT=%BACKEND_PORT% && set CATRACA_MONITOR_ENABLED=%CATRACA_MONITOR_ENABLED% && set CATRACA_MONITOR_HOST=%CATRACA_MONITOR_HOST% && set CATRACA_MONITOR_PORT=%CATRACA_MONITOR_PORT% && set CATRACA_MONITOR_MODE=%CATRACA_MONITOR_MODE% && npm run dev"
start "AquaTicket PDV Frontend" cmd /k "cd /d "%ROOT%\pdv-frontend" && npm run dev:https:only"
start "AquaTicket Site Publico" cmd /k "cd /d "%ROOT%\site-publico" && npm run dev"
start "AquaTicket Worker Fiscal" cmd /k "cd /d "%ROOT%" && npm run dev-worker"
start "AquaTicket Worker DB" cmd /k "cd /d "%ROOT%" && npm run dev-worker-db"

popd
endlocal

