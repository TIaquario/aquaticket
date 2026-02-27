@echo off
setlocal

set ROOT=%~dp0..
pushd "%ROOT%"

echo Iniciando AquaTicket HOMOLOG em 3 janelas...
echo Backend:      http://192.168.10.20:3000
echo PDV Frontend: http://192.168.10.20:5173
echo Site Publico: http://192.168.10.20:5174

start "AquaTicket Backend" cmd /k "cd /d "%ROOT%" && set HOST=0.0.0.0 && set PORT=3000 && npm run dev"
start "AquaTicket PDV Frontend" cmd /k "cd /d "%ROOT%\pdv-frontend" && npm run dev"
start "AquaTicket Site Publico" cmd /k "cd /d "%ROOT%\site-publico" && npm run dev"

popd
endlocal

