const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const orderId = process.argv[2];
  if (!orderId) {
    console.error('Uso: node scripts/reopen_refund_pending.js <orderId>');
    process.exit(1);
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { Transaction: true },
  });

  if (!order) {
    throw new Error(`Pedido nao encontrado: ${orderId}`);
  }

  let updated = 0;

  for (const tx of order.Transaction || []) {
    const fiscal =
      tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
        ? tx.fiscalData
        : {};
    const paymentMethod = String(tx.paymentMethod || '').toUpperCase();
    if (paymentMethod !== 'PIX') continue;

    const paymentTransactionId = String(fiscal.paymentTransactionId || '').trim();
    if (!paymentTransactionId) continue;

    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        status: 'REFUND_PENDING',
        fiscalData: {
          ...fiscal,
          refundStatus: 'REFUND_PENDING',
          refundMessage: 'Reaberto manualmente para reprocessamento de estorno PIX.',
          refundRetriedAt: new Date().toISOString(),
          refundReopenedAt: new Date().toISOString(),
        },
      },
    });
    updated += 1;
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        orderId,
        updatedTransactions: updated,
        message:
          updated > 0
            ? 'Transacao PIX marcada como REFUND_PENDING. Pode reprocessar estorno.'
            : 'Nenhuma transacao PIX com referencia encontrada para reabrir.',
      },
      null,
      2
    )
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

