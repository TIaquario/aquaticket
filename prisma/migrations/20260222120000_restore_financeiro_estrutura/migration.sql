-- Restore legacy financeiro structure required by src/server.ts

ALTER TABLE financeiro_contas
ADD COLUMN IF NOT EXISTS account_id TEXT NULL,
ADD COLUMN IF NOT EXISTS cost_center_id TEXT NULL,
ADD COLUMN IF NOT EXISTS source_type VARCHAR(32) NULL,
ADD COLUMN IF NOT EXISTS source_id TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_financeiro_contas_account_center
ON financeiro_contas (account_id, cost_center_id);

CREATE TABLE IF NOT EXISTS financeiro_plano_contas (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  kind VARCHAR(16) NOT NULL,
  parent_id TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_plano_contas_code ON financeiro_plano_contas (code);
CREATE INDEX IF NOT EXISTS idx_financeiro_plano_contas_kind_active ON financeiro_plano_contas (kind, is_active);

CREATE TABLE IF NOT EXISTS financeiro_centros_custo (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_centros_custo_code ON financeiro_centros_custo (code);
CREATE INDEX IF NOT EXISTS idx_financeiro_centros_custo_active ON financeiro_centros_custo (is_active, name);

CREATE TABLE IF NOT EXISTS financeiro_lancamentos (
  id TEXT PRIMARY KEY,
  kind VARCHAR(16) NOT NULL,
  description TEXT NOT NULL,
  counterparty TEXT NULL,
  category TEXT NULL,
  amount NUMERIC(14,2) NOT NULL,
  due_date DATE NOT NULL,
  account_id TEXT NULL,
  cost_center_id TEXT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'ABERTO',
  notes TEXT NULL,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financeiro_lancamentos_due_status ON financeiro_lancamentos (due_date, status);
CREATE INDEX IF NOT EXISTS idx_financeiro_lancamentos_refs ON financeiro_lancamentos (account_id, cost_center_id);

CREATE TABLE IF NOT EXISTS financeiro_orcamentos_mensais (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  kind VARCHAR(16) NOT NULL,
  account_id TEXT NULL,
  cost_center_id TEXT NULL,
  amount NUMERIC(14,2) NULL,
  planned_amount NUMERIC(14,2) NOT NULL,
  notes TEXT NULL,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_orcamentos_scope
ON financeiro_orcamentos_mensais (year, month, kind, account_id, cost_center_id);

CREATE TABLE IF NOT EXISTS financeiro_fechamentos_mensais (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'ABERTO',
  closed_by TEXT NULL,
  closed_at TIMESTAMPTZ NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_fechamentos_periodo
ON financeiro_fechamentos_mensais (year, month);

CREATE TABLE IF NOT EXISTS financeiro_cobranca_historico (
  id TEXT PRIMARY KEY,
  conta_id TEXT NOT NULL,
  channel VARCHAR(16) NOT NULL,
  note TEXT NOT NULL,
  next_action_date DATE NULL,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financeiro_cobranca_conta_created
ON financeiro_cobranca_historico (conta_id, created_at DESC);

CREATE TABLE IF NOT EXISTS financeiro_extrato_bancario (
  id TEXT PRIMARY KEY,
  tx_date DATE NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  direction VARCHAR(8) NOT NULL,
  reference TEXT NULL,
  document_ref TEXT NULL,
  matched_conta_id TEXT NULL,
  matched_at TIMESTAMPTZ NULL,
  match_score NUMERIC(6,2) NULL,
  match_rule VARCHAR(32) NULL,
  manual_match BOOLEAN NOT NULL DEFAULT FALSE,
  match_note TEXT NULL,
  imported_by TEXT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financeiro_extrato_tx_date
ON financeiro_extrato_bancario (tx_date DESC, imported_at DESC);

CREATE INDEX IF NOT EXISTS idx_financeiro_extrato_match_status
ON financeiro_extrato_bancario (tx_date DESC, direction, matched_conta_id);
