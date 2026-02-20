-- Financeiro models consolidation
CREATE TABLE IF NOT EXISTS "financeiro_dre_snapshots" (
  "id" TEXT NOT NULL,
  "snapshot_date" DATE NOT NULL,
  "period_start" TIMESTAMPTZ NOT NULL,
  "period_end" TIMESTAMPTZ NOT NULL,
  "gross_revenue" DECIMAL(14,2) NOT NULL,
  "net_revenue" DECIMAL(14,2) NOT NULL,
  "net_operational_result" DECIMAL(14,2) NOT NULL,
  "net_margin_pct" DECIMAL(8,2) NOT NULL,
  "tickets_sold" INTEGER NOT NULL,
  "paid_orders" INTEGER NOT NULL,
  "canceled_orders" INTEGER NOT NULL,
  "courtesy_orders" INTEGER NOT NULL,
  "payload" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "financeiro_dre_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "financeiro_dre_snapshots_snapshot_date_key"
ON "financeiro_dre_snapshots"("snapshot_date");

CREATE INDEX IF NOT EXISTS "idx_financeiro_dre_snapshots_date"
ON "financeiro_dre_snapshots"("snapshot_date" DESC);

CREATE TABLE IF NOT EXISTS "financeiro_contas" (
  "id" TEXT NOT NULL,
  "kind" VARCHAR(16) NOT NULL,
  "description" TEXT NOT NULL,
  "counterparty" TEXT,
  "category" TEXT,
  "status" VARCHAR(16) NOT NULL DEFAULT 'ABERTO',
  "amount" DECIMAL(14,2) NOT NULL,
  "due_date" DATE NOT NULL,
  "paid_at" TIMESTAMPTZ,
  "paid_amount" DECIMAL(14,2),
  "notes" TEXT,
  "created_by" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "financeiro_contas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_financeiro_contas_due_date"
ON "financeiro_contas"("due_date" DESC);

CREATE INDEX IF NOT EXISTS "idx_financeiro_contas_kind_status"
ON "financeiro_contas"("kind", "status");
