const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.$queryRawUnsafe(`
    SELECT
      o.id as order_id,
      o.status as order_status,
      o.total,
      o."createdAt" as order_created_at,
      t.id as transaction_id,
      t."paymentMethod" as payment_method,
      t.amount as tx_amount,
      t.status as tx_status,
      t."fiscalData" as fiscal_data
    FROM "Order" o
    JOIN "Transaction" t ON t."orderId" = o.id
    WHERE t."paymentMethod" IN ('CREDIT','CREDITO','DEBIT','DEBITO')
    ORDER BY o."createdAt" DESC
    LIMIT 120
  `);

  const audits = await prisma.$queryRawUnsafe(`
    SELECT created_at, action, entity_id, status, details
    FROM system_audit_logs
    WHERE action IN ('PDV_ORDER_CANCEL','PDV_ORDER_REFUND_RETRY')
    ORDER BY created_at DESC
    LIMIT 1200
  `);

  const targetOrderIds = new Set(rows.map((row) => row.order_id));
  const relatedAudits = audits.filter((entry) => targetOrderIds.has(entry.entity_id));

  const cardTransactions = rows.map((row) => {
    const fiscalData = row.fiscal_data && typeof row.fiscal_data === 'object' ? row.fiscal_data : {};
    return {
      orderId: row.order_id,
      orderStatus: row.order_status,
      total: row.total,
      orderCreatedAt: row.order_created_at,
      transactionId: row.transaction_id,
      paymentMethod: row.payment_method,
      txAmount: row.tx_amount,
      txStatus: row.tx_status,
      paymentTransactionId: fiscalData.paymentTransactionId || null,
      providerTransactionId: fiscalData.providerTransactionId || null,
      refundStatus: fiscalData.refundStatus || null,
      refundMessage: fiscalData.refundMessage || null,
      refundAt: fiscalData.refundAt || null,
      refundRetriedAt: fiscalData.refundRetriedAt || null,
    };
  });

  const output = {
    generatedAt: new Date().toISOString(),
    summary: {
      cardTransactions: cardTransactions.length,
      relatedAudits: relatedAudits.length,
    },
    cardTransactions,
    cancelAndRetryAudits: relatedAudits,
  };

  const outDir = path.join(process.cwd(), 'runtime');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  const filePath = path.join(outDir, `pagbank-refund-support-packet-${Date.now()}.json`);
  fs.writeFileSync(filePath, JSON.stringify(output, null, 2), 'utf-8');
  console.log(filePath);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

