-- CreateTable
CREATE TABLE "MovimentacaoFiscal" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "xml" TEXT,
    "status" TEXT NOT NULL,
    "contingencia" BOOLEAN NOT NULL DEFAULT false,
    "errorLog" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MovimentacaoFiscal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MovimentacaoFiscal_orderId_key" ON "MovimentacaoFiscal"("orderId");

-- AddForeignKey
ALTER TABLE "MovimentacaoFiscal" ADD CONSTRAINT "MovimentacaoFiscal_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
