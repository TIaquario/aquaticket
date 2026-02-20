CREATE TABLE IF NOT EXISTS financeiro_categorias (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_categorias_name_ci
ON financeiro_categorias (LOWER(name));

CREATE INDEX IF NOT EXISTS idx_financeiro_categorias_active_name
ON financeiro_categorias (is_active, name);
