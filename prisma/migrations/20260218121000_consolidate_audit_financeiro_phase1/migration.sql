-- Consolidacao fase 1: auditoria + estruturas financeiras runtime

CREATE TABLE IF NOT EXISTS system_audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NULL,
  user_email TEXT NULL,
  user_role TEXT NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(120) NOT NULL,
  entity_id TEXT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'SUCCESS',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT NULL,
  user_agent TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_system_audit_logs_created_at
ON system_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_system_audit_logs_action
ON system_audit_logs (action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_system_audit_logs_user
ON system_audit_logs (user_id, created_at DESC);

-- financeiro_contas: campos adicionais usados em runtime
ALTER TABLE financeiro_contas ADD COLUMN IF NOT EXISTS account_id TEXT NULL;
ALTER TABLE financeiro_contas ADD COLUMN IF NOT EXISTS cost_center_id TEXT NULL;
ALTER TABLE financeiro_contas ADD COLUMN IF NOT EXISTS source_type VARCHAR(32) NULL DEFAULT 'MANUAL';
ALTER TABLE financeiro_contas ADD COLUMN IF NOT EXISTS source_id TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_financeiro_contas_account_center
ON financeiro_contas (account_id, cost_center_id, status, due_date DESC);

CREATE TABLE IF NOT EXISTS financeiro_plano_contas (
  id TEXT PRIMARY KEY,
  code VARCHAR(32) NOT NULL,
  name TEXT NOT NULL,
  kind VARCHAR(16) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(code)
);

CREATE INDEX IF NOT EXISTS idx_financeiro_plano_contas_kind_active
ON financeiro_plano_contas (kind, is_active, code);

CREATE TABLE IF NOT EXISTS financeiro_centros_custo (
  id TEXT PRIMARY KEY,
  code VARCHAR(32) NOT NULL,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(code)
);

CREATE INDEX IF NOT EXISTS idx_financeiro_centros_custo_active
ON financeiro_centros_custo (is_active, code);

CREATE TABLE IF NOT EXISTS financeiro_lancamentos (
  id TEXT PRIMARY KEY,
  kind VARCHAR(16) NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  due_date DATE NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'ABERTO',
  account_id TEXT NULL,
  cost_center_id TEXT NULL,
  source_type VARCHAR(32) NULL DEFAULT 'MANUAL',
  source_id TEXT NULL,
  notes TEXT NULL,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financeiro_lancamentos_due_status
ON financeiro_lancamentos (due_date DESC, status, kind);

CREATE TABLE IF NOT EXISTS financeiro_orcamentos_mensais (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  kind VARCHAR(16) NOT NULL,
  account_id TEXT NULL,
  cost_center_id TEXT NULL,
  amount NUMERIC(14,2) NOT NULL,
  notes TEXT NULL,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financeiro_orcamentos_period_kind
ON financeiro_orcamentos_mensais (year DESC, month DESC, kind);

CREATE TABLE IF NOT EXISTS financeiro_fechamentos_mensais (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  status VARCHAR(16) NOT NULL,
  closed_by TEXT NULL,
  closed_at TIMESTAMPTZ NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(year, month)
);

CREATE INDEX IF NOT EXISTS idx_financeiro_fechamentos_period
ON financeiro_fechamentos_mensais (year DESC, month DESC, status);

CREATE TABLE IF NOT EXISTS financeiro_cobranca_historico (
  id TEXT PRIMARY KEY,
  conta_id TEXT NOT NULL,
  channel VARCHAR(32) NOT NULL,
  note TEXT NOT NULL,
  next_action_date DATE NULL,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financeiro_cobranca_conta
ON financeiro_cobranca_historico (conta_id, created_at DESC);

CREATE TABLE IF NOT EXISTS financeiro_extrato_bancario (
  id TEXT PRIMARY KEY,
  tx_date DATE NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  direction VARCHAR(8) NOT NULL,
  reference TEXT NULL,
  imported_by TEXT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financeiro_extrato_date_direction
ON financeiro_extrato_bancario (tx_date DESC, direction);
