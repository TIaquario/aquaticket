@echo off
setlocal

echo ==============================================
echo  AquaTicket - Encerrar Homologacao
echo ==============================================

echo.
echo Fechando janelas do ambiente homologacao...
taskkill /FI "WINDOWTITLE eq AquaTicket Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq AquaTicket PDV Frontend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq AquaTicket Site Publico*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq AquaTicket Worker Fiscal*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq AquaTicket Worker DB*" /T /F >nul 2>&1

echo.
echo Limpando processos Node relacionados ao AquaTicket (fallback)...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$targets = @('src\\server.ts','src\\workers\\fiscal.worker.ts','src\\workers\\database.worker.ts','vite --host 0.0.0.0 --port 5173','set VITE_HTTPS=true&& vite --host 0.0.0.0 --port 5173','vite preview --host 0.0.0.0 --port 5173','vite --host 0.0.0.0 --port 5174');" ^
  "$procs = Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $cmd = $_.CommandLine; $cmd -and ($targets | ForEach-Object { $cmd -like \"*$_*\" } | Where-Object { $_ } | Measure-Object).Count -gt 0 };" ^
  "foreach($p in $procs){ Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue };" ^
  "exit 0"

echo.
echo [OK] Encerramento solicitado.
echo Verifique se restou alguma janela manualmente, se necessario.

endlocal
