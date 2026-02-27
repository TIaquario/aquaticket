@echo off
setlocal

set ROOT=%~dp0..
pushd "%ROOT%"

echo ==============================================
echo  AquaTicket - Pre-check de Homologacao
echo ==============================================

where powershell >nul 2>&1
if errorlevel 1 (
  echo [ERRO] PowerShell nao encontrado.
  popd
  exit /b 1
)

echo.
echo [1/3] Verificando PostgreSQL em 127.0.0.1:5432...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ok = Test-NetConnection 127.0.0.1 -Port 5432 -WarningAction SilentlyContinue; if($ok.TcpTestSucceeded){ exit 0 } else { exit 1 }"
if errorlevel 1 (
  echo [FALHA] PostgreSQL nao respondeu na porta 5432.
  echo         Inicie o servico do PostgreSQL antes de continuar.
  popd
  exit /b 1
)
echo [OK] PostgreSQL ativo.

echo.
echo [2/3] Verificando Redis em 127.0.0.1:6379...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ok = Test-NetConnection 127.0.0.1 -Port 6379 -WarningAction SilentlyContinue; if($ok.TcpTestSucceeded){ exit 0 } else { exit 1 }"
if errorlevel 1 (
  echo [FALHA] Redis nao respondeu na porta 6379.
  echo         Inicie o servico do Redis antes de continuar.
  popd
  exit /b 1
)
echo [OK] Redis ativo.

echo.
echo [3/3] Iniciando ambiente homologacao completo...
call "%ROOT%\scripts\dev-homolog-full.cmd"
if errorlevel 1 (
  echo [FALHA] Nao foi possivel iniciar o ambiente completo.
  popd
  exit /b 1
)

echo.
echo [OK] Ambiente iniciado.
echo      Backend:      http://192.168.10.20:3000
echo      PDV Frontend: http://192.168.10.20:5173
echo      Site Publico: http://192.168.10.20:5174

popd
endlocal

