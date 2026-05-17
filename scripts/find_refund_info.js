const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const shortCode = process.argv[2];
  if (!shortCode) {
    console.error('Uso: node scripts/find_refund_info.js <codigo_curto_ex: cmp9w2la>');
    process.exit(1);
  }

  const orders = await prisma.order.findMany({
    where: { id: { startsWith: shortCode } },
    include: {
      Transaction: true,
      User: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const result = orders.map((order) => ({
    orderId: order.id,
    shortCode: order.id.slice(0, 8),
    status: order.status,
    total: Number(order.total || 0),
    createdAt: order.createdAt,
    canceledAt: order.canceledAt,
    canceledBy: order.canceledBy,
    cancelReason: order.cancelReason,
    operator: order.User,
    transactions: (order.Transaction || []).map((tx) => {
      const fiscal =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? tx.fiscalData
          : {};
      return {
        transactionRowId: tx.id,
        paymentMethod: tx.paymentMethod,
        amount: Number(tx.amount || 0),
        status: tx.status,
        paymentTransactionId: fiscal.paymentTransactionId || null,
        providerTransactionId: fiscal.providerTransactionId || null,
        refundStatus: fiscal.refundStatus || null,
        refundAt: fiscal.refundAt || null,
        refundMessage: fiscal.refundMessage || null,
        refundReason: fiscal.refundReason || null,
        cancellationId: fiscal.cancellationId || null,
      };
    }),
  }));

  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

