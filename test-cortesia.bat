@echo off
REM Script de teste do endpoint /cortesia

echo ========================================
echo Teste do Endpoint /cortesia - AquaTicket
echo ========================================
echo.

echo Passo 1: Verificando se o servidor esta rodando...
curl -s http://localhost:3000/ticket-categories > nul
if %errorlevel% neq 0 (
    echo [ERRO] Servidor nao esta respondendo na porta 3000
    echo Execute: npm run dev
    exit /b 1
)
echo [OK] Servidor esta rodando!
echo.

echo Passo 2: Buscando categorias de ingressos...
curl -s http://localhost:3000/ticket-categories > ticket-temp.json
type ticket-temp.json
echo.
echo.

echo Passo 3: Testando endpoint /cortesia...
echo Digite o ID do ticket para gerar cortesia:
set /p TICKET_ID="ID do Ticket: "

if "%TICKET_ID%"=="" (
    echo [ERRO] ID do ticket nao pode ser vazio!
    del ticket-temp.json
    exit /b 1
)

echo.
echo Gerando 2 cortesias para teste...
curl -X POST http://localhost:3000/cortesia ^
  -H "Content-Type: application/json" ^
  -d "{\"ticketId\":\"%TICKET_ID%\",\"quantity\":2,\"observacao\":\"Teste automatizado\",\"userId\":\"admin-teste\"}"

echo.
echo.
echo ========================================
echo Teste concluido!
echo ========================================

del ticket-temp.json
pause
