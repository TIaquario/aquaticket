@echo off
setlocal

set ROOT=%~dp0..
set BIND_HOST=0.0.0.0
set BACKEND_PORT=3000
set PDV_PORT=5173
set SITE_PORT=5174
set PUBLIC_HOST=192.168.10.20

pushd "%ROOT%"

echo Iniciando AquaTicket - OPERACAO ESTAVEL (SEM HMR)...
echo.
echo [1/5] Backend API........ http://%PUBLIC_HOST%:%BACKEND_PORT%
echo [2/5] PDV Estavel........ https://%PUBLIC_HOST%:%PDV_PORT%
echo [3/5] Site Publico....... http://%PUBLIC_HOST%:%SITE_PORT%
echo [4/5] Worker Fiscal...... fila fiscalQueue
echo [5/5] Worker Banco....... fila dbUpdateQueue
echo.
echo Pre-requisito: PostgreSQL e Redis precisam estar rodando.

set REDIS_OK=0
for /f %%R in ('powershell -NoProfile -ExecutionPolicy Bypass -Command "try { if (Test-NetConnection -ComputerName '127.0.0.1' -Port 6379 -InformationLevel Quiet) { '1' } else { '0' } } catch { '0' }"') do set REDIS_OK=%%R
set AQUA_REDIS_AVAILABLE=%REDIS_OK%

echo.
echo Encerrando instancias anteriores...
call "%ROOT%\scripts\stop-homolog.cmd" >nul 2>&1

echo.
echo Liberando portas %BACKEND_PORT%, %PDV_PORT% e %SITE_PORT%...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ports=@(%BACKEND_PORT%,%PDV_PORT%,%SITE_PORT%); foreach($port in $ports){ $owners=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; foreach($owner in $owners){ if($owner){ $proc=Get-Process -Id $owner -ErrorAction SilentlyContinue; if($proc){ Write-Host ('Porta {0}: encerrando PID {1} ({2})' -f $port,$owner,$proc.ProcessName); Stop-Process -Id $owner -Force -ErrorAction SilentlyContinue } } } }"
timeout /t 2 /nobreak >nul

start "AquaTicket Backend" cmd /k "cd /d "%ROOT%" && set HOST=%BIND_HOST% && set PORT=%BACKEND_PORT% && npm run dev"
start "AquaTicket PDV Frontend" cmd /k "cd /d "%ROOT%\pdv-frontend" && npm run start:https:stable"
start "AquaTicket Site Publico" cmd /k "cd /d "%ROOT%\site-publico" && npm run start:stable"
if "%REDIS_OK%"=="1" (
  echo Redis disponivel: iniciando workers.
) else (
  echo.
  echo [AVISO] Redis nao respondeu em localhost:6379.
  echo [AVISO] Workers Fiscal e DB serao abertos em modo de espera.
  echo [AVISO] O backend, PDV e site continuam subindo normalmente.
)

start "AquaTicket Worker Fiscal" cmd /k "cd /d "%ROOT%" && npm run dev-worker"
start "AquaTicket Worker DB" cmd /k "cd /d "%ROOT%" && npm run dev-worker-db"

echo.
echo [OK] Ambiente estavel iniciado.
echo Dica: use scripts\stop-homolog.cmd para encerrar tudo.

popd
endlocal
