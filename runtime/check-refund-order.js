const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function run() {
  const orderId = 'cmpk56emb0001d102svf1hzyh';
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      Transaction: true,
      OrderItem: true,
    },
  });

  if (!order) {
    console.log(JSON.stringify({ found: false, orderId }, null, 2));
    return;
  }

  const tx = (order.Transaction || []).map((t) => {
    const f = t.fiscalData && typeof t.fiscalData === 'object' ? t.fiscalData : {};
    return {
      id: t.id,
      paymentMethod: t.paymentMethod,
      amount: t.amount,
      status: t.status,
      paymentTransactionId: f.paymentTransactionId || f.transactionId || f.providerTransactionId || null,
      refundStatus: f.refundStatus || null,
      refundMessage: f.refundMessage || null,
      refundAt: f.refundAt || null,
      partialFinancialRefunded: f.partialFinancialRefunded || null,
    };
  });

  console.log(JSON.stringify({
    found: true,
    order: {
      id: order.id,
      status: order.status,
      total: order.total,
      createdAt: order.createdAt,
      canceledAt: order.canceledAt,
      orderItems: order.OrderItem.length,
    },
    transactions: tx,
  }, null, 2));
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
}).finally(async () => {
  await prisma.$disconnect();
});
