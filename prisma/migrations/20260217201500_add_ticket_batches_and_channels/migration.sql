-- Passo 2 bilheteria: canais de venda + lotes com virada automatica de preco
CREATE TYPE "SalesChannel" AS ENUM ('PDV', 'SITE', 'BOTH');

ALTER TABLE "Ticket"
ADD COLUMN "allowPdv" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "allowSite" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "TicketBatch" (
  "id" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "salesChannel" "SalesChannel" NOT NULL DEFAULT 'BOTH',
  "price" DOUBLE PRECISION NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3),
  "priority" INTEGER NOT NULL DEFAULT 1,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TicketBatch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TicketBatch_ticketId_idx" ON "TicketBatch"("ticketId");
CREATE INDEX "TicketBatch_ticketId_isActive_salesChannel_startsAt_endsAt_idx"
  ON "TicketBatch"("ticketId", "isActive", "salesChannel", "startsAt", "endsAt");
CREATE UNIQUE INDEX "TicketBatch_ticketId_name_key" ON "TicketBatch"("ticketId", "name");

ALTER TABLE "TicketBatch"
ADD CONSTRAINT "TicketBatch_ticketId_fkey"
FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
