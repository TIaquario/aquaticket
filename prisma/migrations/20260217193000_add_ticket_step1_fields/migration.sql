-- Step 1 bilheteria: ampliar cadastro de ingressos com campos operacionais
ALTER TABLE "Ticket"
ADD COLUMN "code" TEXT,
ADD COLUMN "category" TEXT,
ADD COLUMN "serviceFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "minPerOrder" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "maxPerOrder" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "allowCourtesy" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "saleStartAt" TIMESTAMP(3),
ADD COLUMN "saleEndAt" TIMESTAMP(3),
ADD COLUMN "sessionDate" TIMESTAMP(3);

CREATE UNIQUE INDEX "Ticket_code_key" ON "Ticket"("code");
CREATE INDEX "Ticket_isActive_idx" ON "Ticket"("isActive");
CREATE INDEX "Ticket_category_idx" ON "Ticket"("category");
CREATE INDEX "Ticket_sessionDate_idx" ON "Ticket"("sessionDate");
