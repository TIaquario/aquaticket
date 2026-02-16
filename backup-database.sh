#!/bin/bash
# ================================================
# Script de Backup Automatizado - AquaTicket
# Executa dump do PostgreSQL e envia para a nuvem
# ================================================

BACKUP_DIR="/opt/backups/aquaticket"
DB_NAME="aquaticket"
DB_USER="postgres"
DB_HOST="localhost"
DB_PORT="5432"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/aquaticket_$TIMESTAMP.sql"

# Criar diretório de backup se não existir
mkdir -p "$BACKUP_DIR"

echo "[$(date)] Iniciando backup do banco de dados AquaTicket..."

# Executar pg_dump
pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -F c -b -v -f "$BACKUP_FILE"

if [ $? -eq 0 ]; then
    echo "[$(date)] Backup local concluído com sucesso: $BACKUP_FILE"
    
    # Compactar o backup para economizar espaço
    gzip "$BACKUP_FILE"
    echo "[$(date)] Backup compactado: $BACKUP_FILE.gz"
    
    # OPCIONAL: Enviar para nuvem usando rclone ou AWS CLI
    # Exemplo com Google Drive via rclone:
    # rclone copy "$BACKUP_FILE.gz" gdrive:AquaTicket/Backups/
    
    # Exemplo com AWS S3:
    # aws s3 cp "$BACKUP_FILE.gz" s3://aquaticket-backups/
    
    # Limpar backups com mais de 30 dias
    find "$BACKUP_DIR" -name "*.gz" -type f -mtime +30 -delete
    
    echo "[$(date)] Backup concluído! Backups antigos foram removidos."
else
    echo "[$(date)] ERRO: Falha ao executar backup!"
    exit 1
fi
