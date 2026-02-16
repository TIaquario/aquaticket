@echo off
REM ================================================
REM Script de Backup Automatizado - AquaTicket
REM Executa dump do PostgreSQL e envia para a nuvem
REM ================================================

SET BACKUP_DIR=C:\Backups\AquaTicket
SET DB_NAME=aquaticket
SET DB_USER=postgres
SET DB_HOST=localhost
SET DB_PORT=5432
SET TIMESTAMP=%date:~-4,4%%date:~-10,2%%date:~-7,2%_%time:~0,2%%time:~3,2%%time:~6,2%
SET TIMESTAMP=%TIMESTAMP: =0%
SET BACKUP_FILE=%BACKUP_DIR%\aquaticket_%TIMESTAMP%.sql

REM Criar diretório de backup se não existir
if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%"

echo [%date% %time%] Iniciando backup do banco de dados AquaTicket...

REM Executar pg_dump
"C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -h %DB_HOST% -p %DB_PORT% -U %DB_USER% -d %DB_NAME% -F c -b -v -f "%BACKUP_FILE%"

if %errorlevel% equ 0 (
    echo [%date% %time%] Backup local concluido com sucesso: %BACKUP_FILE%
    
    REM Compactar o backup para economizar espaço
    powershell Compress-Archive -Path "%BACKUP_FILE%" -DestinationPath "%BACKUP_FILE%.zip" -Force
    del "%BACKUP_FILE%"
    
    echo [%date% %time%] Backup compactado: %BACKUP_FILE%.zip
    
    REM OPCIONAL: Enviar para nuvem usando rclone ou AWS CLI
    REM Exemplo com Google Drive via rclone:
    REM rclone copy "%BACKUP_FILE%.zip" gdrive:AquaTicket/Backups/
    
    REM Exemplo com AWS S3:
    REM aws s3 cp "%BACKUP_FILE%.zip" s3://aquaticket-backups/
    
    REM Limpar backups com mais de 30 dias
    forfiles /p "%BACKUP_DIR%" /s /m *.zip /d -30 /c "cmd /c del @path" 2>nul
    
    echo [%date% %time%] Backup concluido! Backups antigos foram removidos.
) else (
    echo [%date% %time%] ERRO: Falha ao executar backup!
    exit /b 1
)
