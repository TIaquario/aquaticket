ALTER TABLE financeiro_categorias
ADD COLUMN IF NOT EXISTS code TEXT;

WITH pending AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS rn
  FROM financeiro_categorias
  WHERE code IS NULL OR TRIM(code) = ''
)
UPDATE financeiro_categorias fc
SET code = 'CAT-' || LPAD(p.rn::text, 4, '0'),
    updated_at = NOW()
FROM pending p
WHERE fc.id = p.id;

ALTER TABLE financeiro_categorias
ALTER COLUMN code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_categorias_code
ON financeiro_categorias (code);
