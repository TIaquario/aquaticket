-- Migration: Adicionar funcionalidades de Cancelamento e Fechamento de Caixa
-- Data: 2026-02-15

BEGIN;

-- 1. Adicionar campos de cancelamento ao Order
ALTER TABLE "Order" ADD COLUMN "canceledAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "canceledBy" TEXT;
ALTER TABLE "Order" ADD COLUMN "cancelReason" TEXT;

-- 2. Criar enum para status de fechamento
CREATE TYPE "FechamentoStatus" AS ENUM ('ABERTO', 'FECHADO');

-- 3. Criar tabela FechamentoCaixa
CREATE TABLE "FechamentoCaixa" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dataAbertura" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dataFechamento" TIMESTAMP(3),
    "totalDinheiro" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalPix" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalDebito" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCredito" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCortesias" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalVendido" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCancelado" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "quantidadeVendas" INTEGER NOT NULL DEFAULT 0,
    "quantidadeCancela" INTEGER NOT NULL DEFAULT 0,
    "observacoes" TEXT,
    "status" "FechamentoStatus" NOT NULL DEFAULT 'ABERTO',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FechamentoCaixa_pkey" PRIMARY KEY ("id")
);

-- 4. Adicionar foreign key
ALTER TABLE "FechamentoCaixa" ADD CONSTRAINT "FechamentoCaixa_userId_fkey" 
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Criar índice para busca por usuário
CREATE INDEX "FechamentoCaixa_userId_idx" ON "FechamentoCaixa"("userId");

-- 6. Criar índice para busca por status
CREATE INDEX "FechamentoCaixa_status_idx" ON "FechamentoCaixa"("status");

COMMIT;
