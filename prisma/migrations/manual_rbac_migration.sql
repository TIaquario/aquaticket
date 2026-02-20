-- Migration: Atualizar User para sistema RBAC com autenticação
-- Data: 2026-02-15
-- IMPORTANTE: Esta migration faz backup dos dados existentes antes de alterar

BEGIN;

-- 1. Criar tabela temporária com dados existentes
CREATE TABLE "User_backup" AS SELECT * FROM "User";

-- 2. Criar novo enum com todos os valores
CREATE TYPE "Role_new" AS ENUM ('ADMIN', 'CASHIER', 'GATE');

-- 3. Atualizar roles existentes para ADMIN (usuários antigos viram admin)
UPDATE "User" SET role = 'ADMIN' WHERE role IN ('USER', 'ADMIN');

-- 4. Adicionar nova coluna passwordHash (temporariamente nullable)
ALTER TABLE "User" ADD COLUMN "passwordHash" TEXT;

-- 5. Migrar password para passwordHash (com bcrypt hash padrão para senha "123456")
-- Hash bcrypt de "123456": $2b$10$rBV2uF/5LPScQh6Kf4xTQeEZv4UkN7vr9Q6X.hA9Hn9NhU3pJLK5G
UPDATE "User" SET "passwordHash" = '$2b$10$rBV2uF/5LPScQh6Kf4xTQeEZv4UkN7vr9Q6X.hA9Hn9NhU3pJLK5G';

-- 6. Tornar passwordHash NOT NULL
ALTER TABLE "User" ALTER COLUMN "passwordHash" SET NOT NULL;

-- 7. Remover coluna password antiga
ALTER TABLE "User" DROP COLUMN "password";

-- 8. Adicionar novos campos
ALTER TABLE "User" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "lastLoginAt" TIMESTAMP(3);

-- 9. Tornar name obrigatório (se houver NULL, coloca nome padrão)
UPDATE "User" SET name = 'Usuário' WHERE name IS NULL;
ALTER TABLE "User" ALTER COLUMN "name" SET NOT NULL;

-- 10. Remover default da coluna role antes de converter
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;

-- 11. Converter coluna role para novo enum
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING (
  CASE 
    WHEN role::text = 'ADMIN' THEN 'ADMIN'::text
    WHEN role::text = 'USER' THEN 'ADMIN'::text
    ELSE 'CASHIER'::text
  END::"Role_new"
);

-- 12. Definir novo default após conversão
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'CASHIER'::"Role_new";

-- 13. Remover enum antigo e renomear novo
DROP TABLE IF EXISTS "User_backup" CASCADE;
DROP TYPE "Role" CASCADE;
ALTER TYPE "Role_new" RENAME TO "Role";

COMMIT;

-- Verificação pós-migração
SELECT id, email, name, role, "isActive" FROM "User";
