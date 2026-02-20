/*
  Warnings:

  - You are about to drop the column `account_id` on the `financeiro_contas` table. All the data in the column will be lost.
  - You are about to drop the column `cost_center_id` on the `financeiro_contas` table. All the data in the column will be lost.
  - You are about to drop the column `source_id` on the `financeiro_contas` table. All the data in the column will be lost.
  - You are about to drop the column `source_type` on the `financeiro_contas` table. All the data in the column will be lost.
  - You are about to drop the `financeiro_categorias` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `financeiro_centros_custo` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `financeiro_cobranca_historico` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `financeiro_extrato_bancario` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `financeiro_fechamentos_mensais` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `financeiro_lancamentos` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `financeiro_orcamentos_mensais` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `financeiro_plano_contas` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `system_audit_logs` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropIndex
DROP INDEX "idx_financeiro_contas_account_center";

-- AlterTable
ALTER TABLE "financeiro_contas" DROP COLUMN "account_id",
DROP COLUMN "cost_center_id",
DROP COLUMN "source_id",
DROP COLUMN "source_type",
ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "financeiro_dre_snapshots" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "payment_orchestrations" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "ticket_categories" ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "updated_at" DROP DEFAULT,
ALTER COLUMN "updated_at" SET DATA TYPE TIMESTAMP(3);

-- DropTable
DROP TABLE "financeiro_categorias";

-- DropTable
DROP TABLE "financeiro_centros_custo";

-- DropTable
DROP TABLE "financeiro_cobranca_historico";

-- DropTable
DROP TABLE "financeiro_extrato_bancario";

-- DropTable
DROP TABLE "financeiro_fechamentos_mensais";

-- DropTable
DROP TABLE "financeiro_lancamentos";

-- DropTable
DROP TABLE "financeiro_orcamentos_mensais";

-- DropTable
DROP TABLE "financeiro_plano_contas";

-- DropTable
DROP TABLE "system_audit_logs";

-- RenameIndex
ALTER INDEX "idx_ticket_categories_name" RENAME TO "ticket_categories_name_idx";
