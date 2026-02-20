CREATE TABLE IF NOT EXISTS "caixa_movimentacoes" (
  "id" TEXT NOT NULL,
  "fechamento_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "tipo" VARCHAR(32) NOT NULL,
  "valor" NUMERIC(14,2) NOT NULL,
  "descricao" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "caixa_movimentacoes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_caixa_movimentacoes_fechamento"
ON "caixa_movimentacoes" ("fechamento_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_caixa_movimentacoes_user"
ON "caixa_movimentacoes" ("user_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "caixa_fechamento_conferencia" (
  "id" TEXT NOT NULL,
  "fechamento_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "dinheiro_contado" NUMERIC(14,2) NOT NULL,
  "pix_contado" NUMERIC(14,2) NOT NULL,
  "debito_contado" NUMERIC(14,2) NOT NULL,
  "credito_contado" NUMERIC(14,2) NOT NULL,
  "dinheiro_esperado" NUMERIC(14,2) NOT NULL,
  "pix_esperado" NUMERIC(14,2) NOT NULL,
  "debito_esperado" NUMERIC(14,2) NOT NULL,
  "credito_esperado" NUMERIC(14,2) NOT NULL,
  "dinheiro_divergencia" NUMERIC(14,2) NOT NULL,
  "pix_divergencia" NUMERIC(14,2) NOT NULL,
  "debito_divergencia" NUMERIC(14,2) NOT NULL,
  "credito_divergencia" NUMERIC(14,2) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "caixa_fechamento_conferencia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "caixa_fechamento_conferencia_fechamento_id_key"
ON "caixa_fechamento_conferencia" ("fechamento_id");
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'caixa_movimentacoes_fechamento_id_fkey'
  ) THEN
    ALTER TABLE "caixa_movimentacoes"
      ADD CONSTRAINT "caixa_movimentacoes_fechamento_id_fkey"
      FOREIGN KEY ("fechamento_id") REFERENCES "FechamentoCaixa"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'caixa_fechamento_conferencia_fechamento_id_fkey'
  ) THEN
    ALTER TABLE "caixa_fechamento_conferencia"
      ADD CONSTRAINT "caixa_fechamento_conferencia_fechamento_id_fkey"
      FOREIGN KEY ("fechamento_id") REFERENCES "FechamentoCaixa"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
