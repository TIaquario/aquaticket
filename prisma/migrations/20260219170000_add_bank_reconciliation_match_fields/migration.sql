DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = current_schema()
      AND table_name = 'financeiro_extrato_bancario'
  ) THEN
    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS document_ref TEXT NULL;

    UPDATE financeiro_extrato_bancario
    SET document_ref = reference
    WHERE document_ref IS NULL
      AND reference IS NOT NULL;

    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS matched_conta_id TEXT NULL;

    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS matched_at TIMESTAMPTZ NULL;

    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS match_score NUMERIC(6,2) NULL;

    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS match_rule VARCHAR(32) NULL;

    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS manual_match BOOLEAN NOT NULL DEFAULT FALSE;

    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS match_note TEXT NULL;

    CREATE INDEX IF NOT EXISTS idx_financeiro_extrato_match_status
    ON financeiro_extrato_bancario (tx_date DESC, direction, matched_conta_id);
  END IF;
END $$;
